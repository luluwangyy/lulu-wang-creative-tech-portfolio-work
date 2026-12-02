// Directional light visibility for the animated rig and static city occluders.
const CinematicShadow = (() => {
  const glsl = /* glsl */`
    uniform sampler2D uCityLightDepth,uRigLightDepth;
    uniform mat4 uCinematicLightMatrix;
    uniform vec3 uCinematicLightDirection;
    uniform float uCinematicLightTexel,uCinematicDepthBias,uCinematicNormalBias;

    vec2 cinematicVisibilityTap(vec2 uv,float receiverDepth){
      float cityDepth=texture2D(uCityLightDepth,uv).r;
      float rigDepth=texture2D(uRigLightDepth,uv).r;
      float cityVisible=step(receiverDepth,cityDepth);
      float rigVisible=step(receiverDepth,rigDepth);
      return vec2(cityVisible*rigVisible,cityVisible*(1.-rigVisible));
    }

    // x is combined key visibility. y is the incremental shadow on a previously lit receiver.
    vec2 cinematicLightVisibility(vec3 world,vec3 normal){
      vec3 n=normalize(normal);
      float incidence=dot(n,uCinematicLightDirection);
      if(incidence<.002)return vec2(1.,0.);
      vec3 shadowPosition=(uCinematicLightMatrix*vec4(world+n*uCinematicNormalBias,1.)).xyz*.5+.5;
      float edge=3.*uCinematicLightTexel;
      if(min(shadowPosition.x,shadowPosition.y)<edge || max(shadowPosition.x,shadowPosition.y)>1.-edge ||
         shadowPosition.z<0. || shadowPosition.z>1.)return vec2(1.,0.);
      float depth=shadowPosition.z-uCinematicDepthBias*mix(1.8,1.,clamp(incidence,0.,1.));
      vec2 uv=shadowPosition.xy;
      float tap=uCinematicLightTexel*1.1;
      vec2 hit=cinematicVisibilityTap(uv,depth)*.28;
      hit+=cinematicVisibilityTap(uv+vec2( .90,.61)*tap,depth)*.18;
      hit+=cinematicVisibilityTap(uv+vec2(-.61,.90)*tap,depth)*.18;
      hit+=cinematicVisibilityTap(uv+vec2(-.90,-.61)*tap,depth)*.18;
      hit+=cinematicVisibilityTap(uv+vec2( .61,-.90)*tap,depth)*.18;
      return hit;
    }
  `;

  function create(THREE, renderer, elephant, options) {
    const lightDir = options.sunDir.clone().normalize();
    const size = Math.min(options.size ?? 1024, renderer.capabilities.maxTextureSize);
    const span = options.span ?? 680;
    const range = options.range ?? 1180;
    const focus = (options.focus ?? new THREE.Vector3(0, 70, 0)).clone();
    const transparentClear = new THREE.Color(0);
    const previousClear = new THREE.Color();
    const cityScene = new THREE.Scene();
    const rigScene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-span / 2, span / 2, span / 2, -span / 2, 1, range);
    const lightMatrix = new THREE.Matrix4();
    const proxyMaterial = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
    const texelMetres = span / size;

    function depthBuffer() {
      const target = new THREE.WebGLRenderTarget(size, size, {
        depthBuffer: true, stencilBuffer: false,
        minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter
      });
      target.depthTexture = new THREE.DepthTexture(size, size, THREE.UnsignedIntType);
      target.depthTexture.minFilter = THREE.NearestFilter;
      target.depthTexture.magFilter = THREE.NearestFilter;
      return target;
    }

    const cityDepth = depthBuffer();
    const rigDepth = depthBuffer();
    const uniforms = {
      uCityLightDepth: { value: cityDepth.depthTexture },
      uRigLightDepth: { value: rigDepth.depthTexture },
      uCinematicLightMatrix: { value: lightMatrix },
      uCinematicLightDirection: { value: lightDir },
      uCinematicLightTexel: { value: 1 / size },
      uCinematicDepthBias: { value: (options.depthBias ?? Math.max(.15, .53 * texelMetres)) / (range - camera.near) },
      uCinematicNormalBias: { value: options.normalBias ?? Math.max(.12, .46 * texelMetres) }
    };

    const rigMaterials = new Map();
    function rigDepthMaterial(original) {
      const cached = rigMaterials.get(original);
      if (cached) return cached;
      const cutout = original.defines?.KIND === 3 || original.vertexShader.includes('attribute vec3 aP;');
      const fragmentShader = cutout
        ? original.fragmentShader.replace(/gl_FragColor\s*=.*?;/g, 'gl_FragColor=vec4(1.);')
          .replace(/#include <(?:tonemapping|colorspace)_fragment>/g, '')
        : 'void main(){gl_FragColor=vec4(1.);}';
      const material = new THREE.ShaderMaterial({
        uniforms: { ...original.uniforms, ...(original.uniforms.uPix ? { uPix: { value: 0 } } : {}) },
        defines: original.defines,
        vertexShader: original.vertexShader,
        fragmentShader,
        colorWrite: false,
        side: original.side
      });
      rigMaterials.set(original, material);
      return material;
    }

    const animals=Array.isArray(elephant)?elephant:[elephant];
    const rigDraws=[];
    for(const animal of animals){
      animal.group.traverse(object => {
        if (!object.isMesh || !object.material?.isShaderMaterial) return;
        if (object.name === 'Elephant ground shadow') return;
        const clone = new THREE.Mesh(object.geometry, rigDepthMaterial(object.material));
        // The source rig computes its animated world position in its vertex shader.
        clone.frustumCulled = false;
        rigScene.add(clone);
        rigDraws.push({clone,source:animal.group});
      });
    }

    let dirty = true;
    const staticSources = new WeakSet();
    function addOccluders(objects) {
      for (const root of objects) {
        root.updateWorldMatrix(true, true);
        root.traverse(object => {
          if (!object.isMesh || !object.geometry || staticSources.has(object)) return;
          const proxy = object.isInstancedMesh
            ? new THREE.InstancedMesh(object.geometry, proxyMaterial, object.count)
            : new THREE.Mesh(object.geometry, proxyMaterial);
          if (object.isInstancedMesh) proxy.instanceMatrix = object.instanceMatrix;
          proxy.matrixAutoUpdate = false;
          proxy.matrix.copy(object.matrixWorld);
          cityScene.add(proxy);
          staticSources.add(object);
          dirty = true;
        });
      }
    }

    function setFocus(point) {
      camera.position.copy(point).addScaledVector(lightDir, range * .46);
      camera.lookAt(point);
      camera.updateMatrixWorld();
      lightMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      dirty = true;
    }

    function capture() {
      const oldTarget = renderer.getRenderTarget();
      const oldAlpha = renderer.getClearAlpha();
      renderer.getClearColor(previousClear);
      renderer.setClearColor(transparentClear, 0);
      try {
        if (dirty) {
          renderer.setRenderTarget(cityDepth);
          renderer.clear(true, true, false);
          renderer.render(cityScene, camera);
          dirty = false;
        }
        renderer.setRenderTarget(rigDepth);
        renderer.clear(true, true, false);
        for(const {clone,source} of rigDraws)clone.visible=source.visible;
        renderer.render(rigScene, camera);
      } finally {
        renderer.setRenderTarget(oldTarget);
        renderer.setClearColor(previousClear, oldAlpha);
      }
    }

    function applyStandardShader(shader, settings = {}) {
      const position = settings.position ?? 'vCinematicWorld';
      const normal = settings.normal ?? 'vCinematicNormal';
      const mode = settings.incremental ? '1.-cinematicVisibility.y' : 'cinematicVisibility.x';
      Object.assign(shader.uniforms, uniforms);
      if (!settings.position && !settings.normal) {
        const declarations = 'varying vec3 vCinematicWorld,vCinematicNormal;\n';
        shader.vertexShader = declarations + shader.vertexShader.replace('#include <begin_vertex>', `
          #include <begin_vertex>
          vCinematicWorld=(modelMatrix*vec4(transformed,1.)).xyz;
          vCinematicNormal=normalize(mat3(modelMatrix)*objectNormal);
        `);
        shader.fragmentShader = declarations + shader.fragmentShader;
      }
      const needle = 'getDirectionalLightInfo( directionalLight, directLight );';
      const chunk = THREE.ShaderChunk.lights_fragment_begin;
      const keyShade = `
        ${needle}
        if(dot(directionalLight.direction,mat3(viewMatrix)*uCinematicLightDirection)>.9995){
          vec2 cinematicVisibility=cinematicLightVisibility(${position},${normal});
          directLight.color*=${mode};
        }
      `;
      shader.fragmentShader = glsl + shader.fragmentShader.replace('#include <lights_fragment_begin>', chunk.replace(needle, keyShade));
    }

    function applyRigLighting(strength = 0.86) {
      const keyStrength = { value: strength };
      for (const material of rigMaterials.keys()) {
        if (material.uniforms.uCinematicKeyStrength) {
          material.uniforms.uCinematicKeyStrength.value = strength;
          continue;
        }
        let source = material.fragmentShader;
        if (!source.includes('vec3 surfaceLight(')) continue;
        if (source.includes('vec3 c=surfaceLight(')) {
          source = source
            .replace('float ao,float roughness){', 'float ao,float roughness,float keyVisibility){')
            .replace(/(vec3 direct=|\bc\+=)uDaliSun/g, '$1(keyVisibility*uDaliSun)')
            .replace(/vec3 c=surfaceLight\(([^;]+)\);/, (_, values) => `
              vec3 physicalNormal=normalize(vN)*(gl_FrontFacing ? 1. : -1.);
              float keyVisibility=mix(1.,cinematicLightVisibility(vW,physicalNormal).x,uCinematicKeyStrength);
              vec3 c=surfaceLight(${values},keyVisibility);
            `);
        } else if (source.includes('vec3 c=fibers*')) {
          source = source.replace('  vec3 c=fibers*', `
            vec3 clothNormal=normalize(cross(dFdx(vW),dFdy(vW)));
            clothNormal*=sign(dot(clothNormal,uSunDir));
            float clothKey=mix(1.,cinematicLightVisibility(vW,clothNormal).x,uCinematicKeyStrength);
            vec3 c=fibers*`).replace('uDaliSun*(.16+.38*back)', 'clothKey*uDaliSun*(.16+.38*back)')
            .replace('c+=uDaliSun*vec3(.052', 'c+=clothKey*uDaliSun*vec3(.052');
        } else continue;
        Object.assign(material.uniforms, uniforms, { uCinematicKeyStrength: keyStrength });
        material.fragmentShader = glsl + 'uniform float uCinematicKeyStrength;\n' + source;
        material.needsUpdate = true;
      }
    }

    function makePlateReceiver(settings = {}) {
      return new THREE.ShaderMaterial({
        uniforms: {
          ...uniforms,
          uPlateShadowStrength: { value: settings.strength ?? .32 },
          uPlateShadowTint: { value: new THREE.Color(settings.color ?? 0x344359) }
        },
        vertexShader: /* glsl */`
          varying vec3 vCinematicWorld,vCinematicNormal;
          void main(){
            vCinematicWorld=(modelMatrix*vec4(position,1.)).xyz;
            vCinematicNormal=normalize(mat3(modelMatrix)*normal);
            gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
          }
        `,
        fragmentShader: glsl + /* glsl */`
          varying vec3 vCinematicWorld,vCinematicNormal;
          uniform float uPlateShadowStrength;
          uniform vec3 uPlateShadowTint;
          void main(){
            vec3 n=normalize(vCinematicNormal);
            float visibility=cinematicLightVisibility(vCinematicWorld,n).y;
            float sunlight=smoothstep(.02,.55,dot(n,uCinematicLightDirection));
            float a=visibility*sunlight*uPlateShadowStrength;
            if(a<.001)discard;
            gl_FragColor=vec4(uPlateShadowTint,a);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }
        `,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1
      });
    }

    setFocus(focus);
    addOccluders(options.occluders ?? []);
    return { capture, addOccluders, setFocus, applyStandardShader, applyRigLighting, makePlateReceiver, uniforms, glsl, camera };
  }

  return { create };
})();
