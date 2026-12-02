// Animate the photographed water only after the last registered camera frame.
function createRecordingTailWater(THREE, scene, plate, shotWater) {
  const matte = document.createElement('canvas');
  matte.width = 960;
  matte.height = 540;
  const drawing = matte.getContext('2d');
  // These points trace the open channel on the calibrated terminal plate,
  // inset from the banks, bridge, piers and red crane in the near foreground.
  const channel = [
    [0, 371], [96, 373], [166, 369], [208, 362], [255, 353], [285, 344],
    [324, 329], [356, 318], [390, 316], [454, 313], [495, 318], [514, 326],
    [519, 350], [552, 359], [558, 376], [579, 383], [624, 392], [685, 400],
    [754, 410], [851, 418], [960, 423], [960, 540], [241, 540], [224, 522],
    [212, 500], [199, 488], [220, 479], [220, 449], [200, 429], [184, 426],
    [177, 408], [149, 396], [100, 386], [48, 396], [0, 403]
  ];
  drawing.filter = 'blur(3px)';
  drawing.fillStyle = '#fff';
  drawing.beginPath();
  drawing.moveTo(...channel[0]);
  for (const point of channel.slice(1)) drawing.lineTo(...point);
  drawing.closePath();
  drawing.fill();
  const waterMask = new THREE.CanvasTexture(matte);
  waterMask.generateMipmaps = false;
  waterMask.minFilter = THREE.LinearFilter;
  waterMask.magFilter = THREE.LinearFilter;

  const viewport = new THREE.Vector2(1, 1);
  const time = { value: 0 };
  const opacity = { value: 0 };
  const sourceRect = plate.optics?.uPlateSourceRect ?? { value: new THREE.Vector4(0, 0, 1, 1) };
  const material = new THREE.ShaderMaterial({
    depthTest: true, depthWrite: false, transparent: true, toneMapped: false,
    uniforms: {
      uPlate: plate.input, uCrop: { value: plate.crop }, uSourceRect: sourceRect,
      uViewport: { value: viewport }, uTime: time, uOpacity: opacity, uWaterMatte: { value: waterMask }
    },
    vertexShader: /* glsl */ `
      varying vec3 vTailWater;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.);
        vTailWater = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uPlate, uWaterMatte;
      uniform vec4 uCrop, uSourceRect;
      uniform vec2 uViewport;
      uniform float uTime, uOpacity;
      varying vec3 vTailWater;

      float wave(float phase) {
        return sin(phase) * (1. - smoothstep(1.20, 3.25, fwidth(phase)));
      }

      void main() {
        vec2 screen = gl_FragCoord.xy / uViewport;
        vec2 plateUV = vec2(uCrop.x, 1. - uCrop.y - uCrop.w) + screen * uCrop.zw;
        float wet = texture2D(uWaterMatte, plateUV).a;
        if (wet < .004) discard;

        vec2 p = vTailWater.xz;
        float t = uTime;
        float drift = .73 * sin(dot(p, vec2(.026, -.018)) + t * .19);
        float a = wave(dot(p, vec2(.149, .061)) - t * .92 + drift);
        float b = wave(dot(p, vec2(-.073, .158)) - t * 1.14 + .64 * a);
        float c = wave(dot(p, vec2(.176, -.264)) - t * 1.44);
        float d = wave(dot(p, vec2(.295, .173)) - t * 1.57 + .41 * b);
        float attenuation = mix(1., .60, smoothstep(520., 1550., length(cameraPosition - vTailWater)));
        vec2 warp = vec2(.00155 * (.68 * a + .32 * c), .00072 * (.74 * b - .26 * d));
        vec2 displaced = plateUV + warp * wet * attenuation;
        float safe = texture2D(uWaterMatte, displaced).a;
        vec2 sampleUV = uSourceRect.xy + mix(plateUV, displaced, safe) * uSourceRect.zw;
        vec3 encoded = texture2D(uPlate, sampleUV).rgb;

        float group = .73 + .27 * sin(dot(p, vec2(.029, .017)) - t * .33);
        float crest = smoothstep(.14, .76, .63 * b + .37 * c) - .32;
        float light = (.020 * (.40 * a + .36 * b + .24 * d) + .014 * crest * group) * attenuation;
        encoded = clamp(encoded + wet * light * vec3(.88, .97, 1.), 0., 1.);
        vec3 linear = mix(encoded * .07739938, pow((encoded + .055) * .9478673, vec3(2.4)),
          step(vec3(.04045), encoded));
        gl_FragColor = vec4(linear, wet * uOpacity);
        #include <colorspace_fragment>
      }
    `
  });

  const mesh = riverMesh(shotWater, material, .004);
  mesh.name = 'Photographic tail water';
  mesh.renderOrder = 4;
  mesh.visible = false;
  scene.add(mesh);

  return {
    resize(width, height) { viewport.set(Math.max(1, width), Math.max(1, height)); },
    update(seconds, alpha) {
      time.value = seconds;
      opacity.value = THREE.MathUtils.clamp(alpha, 0, 1);
      mesh.visible = opacity.value > .003;
    }
  };
}
