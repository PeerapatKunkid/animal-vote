import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DataTexture,
  DoubleSide,
  FloatType,
  GLSL3,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  InstancedInterleavedBuffer,
  InterleavedBufferAttribute,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  RawShaderMaterial,
  RGBAFormat,
  Scene,
  Sphere,
  Vector2,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three'
import { MapControls } from 'three/addons/controls/MapControls.js'
import { mergeBounds, type Bounds, type MapGeometry } from './geometry'
import { capVertex, flatFragment, lineFragment, lineVertex, wallVertex } from './shaders'
import { STRIDE } from './view'

export interface Label {
  element: HTMLElement
  /** Seat whose height the label sits on. */
  seat: number
  x: number
  z: number
  /** World width available to the label, or null when it may overlap its surroundings. */
  span: number | null
  /** World depth available to the label. */
  rise: number | null
  /** Higher wins when two labels would overlap. */
  priority: number
}

export interface SceneCallbacks {
  onHover(seat: number | null, x: number, y: number): void
  onPick(seat: number | null): void
}

interface Size {
  w: number
  h: number
}

interface Pose {
  target: Vector3
  distance: number
  polar: number
  azimuth: number
}

const FLY_MS = 850
const HOME_POLAR = 0.4
const PROVINCE_POLAR = 0.5
const LABEL_GAP = 2
const LIGHT_BORDER = [1, 1, 1] as const
const DARK_BORDER = [0.06, 0.086, 0.094] as const
const LIGHT_OUTLINE = [0.09, 0.13, 0.15] as const
/** Below this many pixels per world unit (a phone showing the whole country) names cannot fit. */
const NAME_SCALE = 4

/** What a label shows, chosen per frame by the room it has. Matches data-tier in the CSS. */
const TIERS = ['full', 'name', 'icon'] as const
type Tier = (typeof TIERS)[number]

const easeInOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2)

/**
 * Owns everything WebGL. Three draw calls (faces, walls, outlines) cover all 400
 * seats; per-seat colour and height live in one small texture, so hover, selection
 * and height animation never touch geometry. Frames are drawn only when something changed.
 */
export class MapScene {
  private readonly renderer: WebGLRenderer
  private readonly scene = new Scene()
  private readonly pickScene = new Scene()
  private readonly camera = new PerspectiveCamera(30, 1, 1, 1200)
  private readonly pickCamera = new PerspectiveCamera()
  private readonly pickTarget = new WebGLRenderTarget(1, 1)
  private readonly controls: MapControls
  private readonly resize: ResizeObserver
  private readonly abort = new AbortController()
  private readonly disposables: { dispose(): void }[] = []

  private readonly current: Float32Array
  private target: Float32Array
  private readonly stateTexture: DataTexture
  private readonly uniforms

  private readonly country: Bounds
  private focus: number[] | null = null
  /** Tints the painted ground shadow; its texture is light-theme coloured. */
  private shadow: MeshBasicMaterial | null = null
  private labels: Label[] = []
  private labelSizes: Record<Tier, Size>[] = []
  private fly: { from: Pose; to: Pose; start: number } | null = null
  private frame = 0
  private lastTime = 0
  private animating = false
  private userMoved = false
  private pointer: { x: number; y: number } | null = null
  private picking = false
  private width = 1
  private height = 1
  private readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')

  constructor(
    private readonly container: HTMLElement,
    private readonly geometry: MapGeometry,
    private readonly callbacks: SceneCallbacks,
  ) {
    this.renderer = new WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    })
    this.renderer.setClearColor(new Color(0), 0)
    const canvas = this.renderer.domElement
    canvas.setAttribute('aria-hidden', 'true')
    container.prepend(canvas)

    this.current = new Float32Array(geometry.count * STRIDE)
    this.target = this.current
    this.stateTexture = new DataTexture(
      this.current,
      geometry.count * 2,
      1,
      RGBAFormat,
      FloatType,
    )
    this.uniforms = {
      uState: { value: this.stateTexture },
      uResolution: { value: new Vector2(1, 1) },
      uPixelRatio: { value: 0 },
      uBorder: { value: new Vector3(...LIGHT_BORDER) },
      uOutline: { value: new Vector3(...LIGHT_OUTLINE) },
    }
    this.disposables.push(this.stateTexture, this.pickTarget, this.renderer)
    this.country = mergeBounds(geometry.bounds)
    this.buildMeshes()

    this.controls = new MapControls(this.camera, canvas)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.12
    this.controls.maxPolarAngle = 1.15
    this.controls.minDistance = 5
    this.controls.zoomToCursor = true
    this.controls.addEventListener('change', this.invalidate)
    this.controls.addEventListener('start', () => {
      this.fly = null
      this.userMoved = true
    })

    this.listen(canvas)
    this.resize = new ResizeObserver(() => this.onResize())
    this.resize.observe(container)
    this.onResize()
  }

  setTheme(dark: boolean) {
    // On dark pages borders read as gaps in the map rather than bright wires.
    this.uniforms.uBorder.value.fromArray(dark ? DARK_BORDER : LIGHT_BORDER)
    this.uniforms.uOutline.value.fromArray(dark ? LIGHT_BORDER : LIGHT_OUTLINE)
    this.shadow?.color.set(dark ? 0x000000 : 0xffffff)
    this.invalidate()
  }

  /** Animates every seat towards a new colour and height. */
  setState(target: Float32Array) {
    this.target = target
    this.animating = true
    this.invalidate()
  }

  setLabels(labels: Label[]) {
    this.labels = [...labels].sort((a, b) => b.priority - a.priority)
    this.measureLabels()
    this.invalidate()
  }

  private measureLabels() {
    // One pass per tier, so the browser lays out three times rather than once per label.
    const [full, name, icon] = TIERS.map((tier) => {
      for (const { element } of this.labels) element.dataset.tier = tier
      return this.labels.map(({ element }) => ({ w: element.offsetWidth, h: element.offsetHeight }))
    })
    this.labelSizes = full.map((size, i) => ({ full: size, name: name[i], icon: icon[i] }))
  }

  /** Frames the given seats, or the whole country when null. */
  focusOn(seats: number[] | null) {
    this.focus = seats
    this.userMoved = false
    this.flyTo(this.poseFor(seats))
  }

  zoom(factor: number) {
    const pose = this.currentPose()
    pose.distance = Math.min(
      this.controls.maxDistance,
      Math.max(this.controls.minDistance, pose.distance * factor),
    )
    this.userMoved = true
    this.flyTo(pose, 260)
  }

  dispose() {
    cancelAnimationFrame(this.frame)
    this.abort.abort()
    this.resize.disconnect()
    this.controls.dispose()
    for (const d of this.disposables) d.dispose()
    this.renderer.domElement.remove()
  }

  // --- setup -----------------------------------------------------------------

  private buildMeshes() {
    const g = this.geometry
    const caps = new BufferGeometry()
    caps.setAttribute('position', new BufferAttribute(g.capPositions, 2))
    caps.setAttribute('aSeat', new BufferAttribute(g.capSeats, 1))
    caps.setIndex(new BufferAttribute(g.capIndex, 1))

    // Walls and outlines are different quads drawn over the same segment buffers.
    const segments = new InstancedInterleavedBuffer(g.segments, 4)
    const info = new InstancedBufferAttribute(g.segmentInfo, 2)
    const quad = (corners: number[]) => {
      const geo = new InstancedBufferGeometry()
      geo.setAttribute('position', new BufferAttribute(new Float32Array(corners), 2))
      geo.setIndex([0, 1, 2, 2, 1, 3])
      geo.setAttribute('aSegment', new InterleavedBufferAttribute(segments, 4, 0))
      geo.setAttribute('aInfo', info)
      geo.instanceCount = g.segments.length / 4
      return geo
    }
    const walls = quad([0, 0, 1, 0, 0, 1, 1, 1])
    const lines = quad([0, -1, 1, -1, 0, 1, 1, 1])

    const material = (vertexShader: string, fragmentShader: string, pick = false) =>
      new RawShaderMaterial({
        glslVersion: GLSL3,
        vertexShader,
        fragmentShader,
        uniforms: this.uniforms,
        defines: pick ? { PICK: '' } : {},
        side: DoubleSide,
      })
    const capMaterial = material(capVertex, flatFragment)
    const wallMaterial = material(wallVertex, flatFragment)
    const lineMaterial = material(lineVertex, lineFragment)
    lineMaterial.transparent = true
    lineMaterial.depthWrite = false
    const capPick = material(capVertex, flatFragment, true)
    const wallPick = material(wallVertex, flatFragment, true)

    const add = (scene: Scene, geo: BufferGeometry, mat: RawShaderMaterial, order = 0) => {
      const mesh = new Mesh(geo, mat)
      // Positions are 2D and heights live in the shader, so three cannot derive bounds.
      geo.boundingSphere = new Sphere()
      mesh.frustumCulled = false
      mesh.matrixAutoUpdate = false
      mesh.renderOrder = order
      scene.add(mesh)
    }
    add(this.scene, caps, capMaterial, 1)
    add(this.scene, walls, wallMaterial, 2)
    add(this.scene, lines, lineMaterial, 3)
    add(this.pickScene, caps, capPick)
    add(this.pickScene, walls, wallPick)
    this.addGroundShadow()

    this.disposables.push(caps, walls, lines)
    this.disposables.push(capMaterial, wallMaterial, lineMaterial, capPick, wallPick)
  }

  /** A soft contact shadow painted once, instead of a per-frame shadow map. */
  private addGroundShadow() {
    const { minX, maxX, minZ, maxZ } = this.country
    const pad = 12
    const w = maxX - minX + pad * 2
    const d = maxZ - minZ + pad * 2
    const px = 4
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(w * px)
    canvas.height = Math.round(d * px)
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    // Draw the land off-canvas and keep only its blurred shadow (works in Safari too).
    ctx.shadowColor = 'rgba(38, 62, 72, 0.42)'
    ctx.shadowBlur = 5 * px
    ctx.shadowOffsetX = canvas.width * 2 + 1.2 * px
    ctx.shadowOffsetY = 2 * px
    ctx.beginPath()
    for (const ring of this.geometry.outlines) {
      for (let i = 0; i < ring.length; i += 2) {
        const x = (ring[i] - minX + pad) * px - canvas.width * 2
        const y = (ring[i + 1] - minZ + pad) * px
        if (i === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      ctx.closePath()
    }
    ctx.fill()

    const texture = new CanvasTexture(canvas)
    const geometry = new PlaneGeometry(w, d).rotateX(-Math.PI / 2)
    const material = new MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false })
    this.shadow = material
    const mesh = new Mesh(geometry, material)
    mesh.position.set((minX + maxX) / 2, -0.05, (minZ + maxZ) / 2)
    this.scene.add(mesh)
    this.disposables.push(texture, geometry, material)
  }

  private listen(canvas: HTMLCanvasElement) {
    const { signal } = this.abort
    let down: { x: number; y: number; id: number } | null = null

    canvas.addEventListener(
      'pointerdown',
      (e) => {
        // A second finger means pinch or rotate, never a tap.
        down = down ? null : { x: e.clientX, y: e.clientY, id: e.pointerId }
        this.clearHover()
      },
      { signal },
    )
    canvas.addEventListener(
      'pointermove',
      (e) => {
        if (e.pointerType === 'touch' || e.buttons) return
        const box = canvas.getBoundingClientRect()
        this.pointer = { x: e.clientX - box.left, y: e.clientY - box.top }
        void this.pickHover()
      },
      { signal },
    )
    canvas.addEventListener(
      'pointerup',
      (e) => {
        const start = down
        down = null
        if (!start || start.id !== e.pointerId || e.button !== 0) return
        if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 6) return
        const box = canvas.getBoundingClientRect()
        this.renderPick(e.clientX - box.left, e.clientY - box.top)
        const pixel = new Uint8Array(4)
        this.renderer.readRenderTargetPixels(this.pickTarget, 0, 0, 1, 1, pixel)
        this.callbacks.onPick(decodeSeat(pixel))
      },
      { signal },
    )
    canvas.addEventListener('pointercancel', () => (down = null), { signal })
    canvas.addEventListener('pointerleave', () => this.clearHover(), { signal })
    canvas.addEventListener('webglcontextrestored', this.invalidate, { signal })
  }

  // --- picking ---------------------------------------------------------------

  /** Draws the single pixel under the pointer with seat ids as colours. */
  private renderPick(x: number, y: number) {
    this.camera.updateMatrixWorld()
    this.pickCamera.copy(this.camera, false)
    this.pickCamera.setViewOffset(this.width, this.height, x, y, 1, 1)
    this.renderer.setRenderTarget(this.pickTarget)
    this.renderer.clear()
    this.renderer.render(this.pickScene, this.pickCamera)
    this.renderer.setRenderTarget(null)
  }

  private async pickHover() {
    // One read in flight at a time; the newest pointer position always wins.
    if (this.picking) return
    this.picking = true
    try {
      while (this.pointer) {
        const at = this.pointer
        this.renderPick(at.x, at.y)
        const pixel = new Uint8Array(4)
        await this.renderer.readRenderTargetPixelsAsync(this.pickTarget, 0, 0, 1, 1, pixel)
        if (this.abort.signal.aborted || !this.pointer) return
        this.callbacks.onHover(decodeSeat(pixel), at.x, at.y)
        if (this.pointer === at) return
      }
    } finally {
      this.picking = false
    }
  }

  private clearHover() {
    this.pointer = null
    this.callbacks.onHover(null, 0, 0)
  }

  // --- camera ----------------------------------------------------------------

  private onResize() {
    const { clientWidth, clientHeight } = this.container
    if (!clientWidth || !clientHeight) return
    const ratio = Math.min(devicePixelRatio, 2)
    // The observer also reports once on start, when nothing has changed yet.
    const same = clientWidth === this.width && clientHeight === this.height
    if (same && ratio === this.uniforms.uPixelRatio.value) return
    this.width = clientWidth
    this.height = clientHeight
    this.renderer.setPixelRatio(ratio)
    this.renderer.setSize(clientWidth, clientHeight)
    this.uniforms.uResolution.value.set(clientWidth * ratio, clientHeight * ratio)
    this.uniforms.uPixelRatio.value = ratio
    this.camera.aspect = clientWidth / clientHeight
    this.camera.updateProjectionMatrix()
    this.measureLabels()

    const home = this.poseFor(null)
    this.controls.maxDistance = home.distance * 1.25
    if (!this.userMoved) this.applyPose(this.poseFor(this.focus))
    // Draw now: resizing clears the canvas, and waiting a frame would flash.
    this.render()
  }

  /** Finds the closest camera that keeps the seats inside the viewport. */
  private poseFor(seats: number[] | null): Pose {
    const box = seats ? mergeBounds(seats.map((i) => this.geometry.bounds[i])) : this.country
    const reach = Math.max(box.maxX - box.minX, box.maxZ - box.minZ)
    const top = seats ? reach * 0.2 : 4
    const polar = seats ? PROVINCE_POLAR : HOME_POLAR
    const camera = this.camera.clone()
    camera.clearViewOffset()
    const pose: Pose = {
      target: new Vector3((box.minX + box.maxX) / 2, 0, (box.minZ + box.maxZ) / 2),
      distance: reach * 2.5,
      polar,
      azimuth: 0,
    }
    // Leave room for the map controls and, on small screens, the title.
    const pad = 28
    const fitX = 1 - (2 * pad) / this.width
    const fitY = 1 - (2 * (pad + 14)) / this.height
    const corner = new Vector3()
    for (let step = 0; step < 14; step++) {
      placeCamera(camera, pose)
      let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity]
      for (let i = 0; i < 8; i++) {
        corner
          .set(i & 1 ? box.maxX : box.minX, i & 2 ? top : 0, i & 4 ? box.maxZ : box.minZ)
          .project(camera)
        x0 = Math.min(x0, corner.x)
        x1 = Math.max(x1, corner.x)
        y0 = Math.min(y0, corner.y)
        y1 = Math.max(y1, corner.y)
      }
      const halfHeight = pose.distance * Math.tan((camera.fov * Math.PI) / 360)
      pose.target.x += ((x0 + x1) / 2) * halfHeight * camera.aspect
      pose.target.z -= (((y0 + y1) / 2) * halfHeight) / Math.cos(polar)
      pose.distance *= Math.max((x1 - x0) / 2 / fitX, (y1 - y0) / 2 / fitY)
    }
    pose.distance = Math.max(pose.distance, 6)
    return pose
  }

  private currentPose(): Pose {
    return {
      target: this.controls.target.clone(),
      distance: this.controls.getDistance(),
      polar: this.controls.getPolarAngle(),
      azimuth: this.controls.getAzimuthalAngle(),
    }
  }

  private applyPose(pose: Pose) {
    this.controls.target.copy(pose.target)
    placeCamera(this.camera, pose)
    this.controls.update()
  }

  private flyMs = FLY_MS

  private flyTo(to: Pose, ms = FLY_MS) {
    if (this.reducedMotion.matches) {
      this.fly = null
      this.applyPose(to)
    } else {
      this.flyMs = ms
      this.fly = { from: this.currentPose(), to, start: performance.now() }
    }
    this.invalidate()
  }

  // --- frame loop ------------------------------------------------------------

  private readonly invalidate = () => {
    if (!this.frame) this.frame = requestAnimationFrame(this.tick)
  }

  private readonly tick = (now: number) => {
    this.frame = 0
    const dt = Math.min((now - this.lastTime) / 1000, 0.05)
    this.lastTime = now
    if (this.fly) this.stepFly(now)
    // While damping, update() fires "change", which schedules the next frame.
    this.controls.update()
    this.clampTarget()
    if (this.animating) this.stepState(dt)
    this.render()
    if (this.fly || this.animating) this.invalidate()
  }

  private stepFly(now: number) {
    const { from, to, start } = this.fly!
    const t = Math.min(1, Math.max(0, (now - start) / this.flyMs))
    const k = easeInOut(t)
    this.applyPose({
      target: from.target.clone().lerp(to.target, k),
      distance: from.distance * (to.distance / from.distance) ** k,
      polar: from.polar + (to.polar - from.polar) * k,
      azimuth: from.azimuth + (to.azimuth - from.azimuth) * k,
    })
    if (t === 1) this.fly = null
  }

  private stepState(dt: number) {
    const k = this.reducedMotion.matches ? 1 : 1 - Math.exp(-dt * 9)
    let rest = 0
    for (let i = 0; i < this.current.length; i++) {
      const diff = this.target[i] - this.current[i]
      this.current[i] += diff * k
      rest = Math.max(rest, Math.abs(diff))
    }
    if (rest < 0.003) {
      this.current.set(this.target)
      this.animating = false
    }
    this.stateTexture.needsUpdate = true
  }

  /** Keeps the map from being dragged out of sight. */
  private clampTarget() {
    const { target } = this.controls
    const x = Math.min(this.country.maxX, Math.max(this.country.minX, target.x))
    const z = Math.min(this.country.maxZ, Math.max(this.country.minZ, target.z))
    if (x === target.x && z === target.z) return
    this.camera.position.x += x - target.x
    this.camera.position.z += z - target.z
    target.set(x, target.y, z)
  }

  private render() {
    this.renderer.render(this.scene, this.camera)
    this.placeLabels()
  }

  private placeLabels() {
    const placed: (Size & { x: number; y: number })[] = []
    const point = new Vector3()
    const pixelsPerUnit =
      this.height / (2 * this.controls.getDistance() * Math.tan((this.camera.fov * Math.PI) / 360))

    this.labels.forEach((label, i) => {
      const { element } = label
      point.set(label.x, this.current[label.seat * STRIDE + 3], label.z).project(this.camera)
      const x = (point.x * 0.5 + 0.5) * this.width
      const y = (-point.y * 0.5 + 0.5) * this.height
      const room = label.span === null ? Infinity : label.span * pixelsPerUnit
      const depth = label.rise === null ? Infinity : label.rise * pixelsPerUnit
      // `slack` keeps two-line labels clear of the borders around them.
      const fits = ({ w, h }: Size, slack: number) =>
        room >= w * slack &&
        depth >= h * slack &&
        x > -w &&
        x < this.width + w &&
        y > -h &&
        y < this.height + h &&
        placed.every(
          (o) =>
            Math.abs(o.x - x) >= (o.w + w) / 2 + LABEL_GAP ||
            Math.abs(o.y - y) >= (o.h + h) / 2 + LABEL_GAP,
        )

      const sizes = this.labelSizes[i]
      const tiers: Tier[] =
        label.span === null ? ['full'] : pixelsPerUnit < NAME_SCALE ? ['icon'] : ['full', 'name']
      const tier = tiers.find((t) => fits(sizes[t], t === 'full' ? 1.3 : 1))
      if (tier) {
        const { w, h } = sizes[tier]
        placed.push({ x, y, w, h })
        if (element.dataset.tier !== tier) element.dataset.tier = tier
        // Whole pixels keep the text sharp.
        element.style.transform = `translate(${Math.round(x - w / 2)}px, ${Math.round(y - h / 2)}px)`
      }
      element.style.visibility = tier ? 'visible' : 'hidden'
    })
  }
}

function placeCamera(camera: PerspectiveCamera, { target, distance, polar, azimuth }: Pose) {
  camera.position.set(
    target.x + distance * Math.sin(polar) * Math.sin(azimuth),
    target.y + distance * Math.cos(polar),
    target.z + distance * Math.sin(polar) * Math.cos(azimuth),
  )
  camera.lookAt(target)
  camera.updateMatrixWorld()
}

const decodeSeat = (p: Uint8Array): number | null => {
  const id = p[0] + p[1] * 256
  return id === 0 ? null : id - 1
}
