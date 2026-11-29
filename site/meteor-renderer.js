import { createParticleModels } from './particle-models.js'

const surfaceOrder = `
  float phaseAt(vec3 p) {
    vec3 cell = floor(p * 26.0);
    float grain = fract(sin(dot(cell, vec3(21.17, 43.83, 77.41))) * 25957.11);
    float inward = 1.0 - clamp(max(abs(p.x) / 1.83, abs(p.z) / 1.32), 0.0, 1.0);
    return 0.025 + inward * 0.71 + grain * 0.23;
  }
`

export function createMeteorRenderer(T, canvas) {
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' })
  renderer.autoClear = false
  renderer.setClearAlpha(0)
  const { exhibits, getCSSColor, studioLights, sampleParticles } = createParticleModels(T)
  const forms = new Map()
  let width = 0, height = 0, pixelRatio = 0

  function prepare(id, aspect) {
    if (forms.has(id)) return forms.get(id)
    const exhibit = exhibits.find((item) => item.id === id)
    if (!exhibit) return
    const accent = getCSSColor(id === 'markdown' ? 'book-accent' : id + '-accent')
    const scene = new T.Scene()
    studioLights(scene, accent)
    const group = new T.Group()
    const solid = new T.Group()
    scene.add(group)
    group.add(solid)
    exhibit.build(solid, renderer, accent)

    const inverse = { value: new T.Matrix4() }
    const surface = { value: 0 }
    for (const material of new Set(solid.children.map((child) => child.material))) {
      material.transparent = material.opacity < 1
      material.onBeforeCompile = (shader) => {
        shader.uniforms.meteorInverse = inverse
        shader.uniforms.meteorSurface = surface
        shader.vertexShader = `uniform mat4 meteorInverse; varying vec3 vMeteorPosition;\n` +
          shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
            vMeteorPosition = (meteorInverse * modelMatrix * vec4(transformed, 1.0)).xyz;`)
        shader.fragmentShader = `uniform float meteorSurface; varying vec3 vMeteorPosition;\n` + surfaceOrder +
          shader.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
            if (phaseAt(vMeteorPosition) > meteorSurface) discard;`)
      }
      material.customProgramCacheKey = () => 'meteor-surface-v1'
    }

    const geometry = sampleParticles(solid, id === 'markdown' ? 5700 : 4600, accent)
    const uniforms = {
      surface, time: { value: 0 }, density: { value: 0 }, alpha: { value: 0 },
      pixelRatio: { value: 1 }, darkInk: { value: getCSSColor('bg') },
      accent: { value: accent }, lightMode: { value: 0 }
    }
    const dust = new T.Points(geometry, new T.ShaderMaterial({
      uniforms,
      transparent: true,
      vertexShader: surfaceOrder + `
        uniform float surface, time, density, alpha, pixelRatio, lightMode;
        uniform vec3 darkInk, accent;
        attribute vec3 tint, seed;
        varying vec3 pointColor;
        varying float opacity;
        void main() {
          float threshold = phaseAt(position);
          float uncovered = 1.0 - smoothstep(threshold - 0.08, threshold + 0.08, surface);
          float angle = seed.x * 6.28318 + time * (1.0 + seed.y);
          vec3 flutter = vec3(cos(angle), sin(angle * 1.29), sin(angle * 0.77));
          vec3 p = position + flutter * uncovered * (0.016 + seed.z * 0.048);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = pixelRatio * (1.05 + seed.z * 1.20);
          vec3 lit = tint + accent * 0.12;
          pointColor = mix(lit, mix(darkInk, accent, 0.15 + seed.y * 0.54), lightMode);
          opacity = uncovered * alpha * (0.42 + 0.55 * seed.y) * step(seed.x, density);
        }
      `,
      fragmentShader: `
        varying vec3 pointColor;
        varying float opacity;
        void main() {
          float radius = length(gl_PointCoord - 0.5) * 2.0;
          if (radius > 0.92 || opacity < 0.01) discard;
          gl_FragColor = vec4(pointColor, opacity * (1.0 - smoothstep(0.34, 1.0, radius)));
          #include <colorspace_fragment>
        }
      `
    }))
    dust.frustumCulled = false
    dust.renderOrder = 3
    group.add(dust)

    const camera = new T.PerspectiveCamera(25, aspect, 0.1, 35)
    const target = new T.Vector3(0, id === 'market' ? 0.13 : 0.19, 0)
    const direction = new T.Vector3(0.20, id === 'market' ? 0.70 : 0.88, 1).normalize()
    const distance = 4.64 / (2 * Math.tan(T.MathUtils.degToRad(camera.fov / 2)) * aspect)
    camera.position.copy(target).addScaledVector(direction, distance)
    camera.lookAt(target)
    const form = { scene, group, solid, dust, inverse, uniforms, camera }
    forms.set(id, form)
    return form
  }

  function startFrame(w, h, ratio) {
    const scale = Math.min(1.35, ratio)
    if (width !== w || height !== h || pixelRatio !== scale) {
      width = w
      height = h
      pixelRatio = scale
      renderer.setPixelRatio(scale)
      renderer.setSize(w, h, false)
    }
    renderer.setScissorTest(false)
    renderer.clear(true, true, false)
    renderer.setScissorTest(true)
  }

  function draw(form, { x, y, w, h, yaw, pitch, surface, formed, alpha, time, light }) {
    const left = Math.round(x - w / 2), bottom = Math.round(height - y - h / 2)
    const viewportWidth = Math.max(1, Math.round(w)), viewportHeight = Math.max(1, Math.round(h))
    const clipX = Math.max(0, left), clipY = Math.max(0, bottom)
    const clipW = Math.min(width, left + viewportWidth) - clipX
    const clipH = Math.min(height, bottom + viewportHeight) - clipY
    if (clipW <= 0 || clipH <= 0) return
    renderer.setViewport(left, bottom, viewportWidth, viewportHeight)
    renderer.setScissor(clipX, clipY, clipW, clipH)
    renderer.clearDepth()

    form.group.rotation.set(pitch, yaw, 0, 'YXZ')
    form.group.updateMatrixWorld(true)
    form.inverse.value.copy(form.group.matrixWorld).invert()
    form.solid.visible = surface > 0.001
    form.dust.visible = surface < 0.999 && alpha > 0.01
    const { uniforms } = form
    uniforms.surface.value = surface
    uniforms.alpha.value = alpha
    uniforms.time.value = time / 1000
    uniforms.density.value = 0.08 + formed * 0.92
    uniforms.pixelRatio.value = pixelRatio
    uniforms.lightMode.value = Number(light)
    renderer.render(form.scene, form.camera)
  }

  return { prepare, startFrame, draw }
}
