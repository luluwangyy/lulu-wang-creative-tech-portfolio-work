// Draw the second viewport from geometry with its own camera and the shared rig poses.
function createRecordingModelPanel(THREE, canvas, modelScene, structures, camera, waterY) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  modelScene.background = new THREE.Color('#252525');
  modelScene.fog = new THREE.FogExp2('#252525', .00026);

  const shaded = {
    land: new THREE.MeshLambertMaterial({ color: '#353535', side: THREE.DoubleSide }),
    buildings: new THREE.MeshLambertMaterial({ color: '#575757', side: THREE.DoubleSide }),
    bridges: new THREE.MeshLambertMaterial({ color: '#626262', side: THREE.DoubleSide })
  };
  const edges = new THREE.LineBasicMaterial({ color: '#979797', transparent: true, opacity: .37, depthWrite: false });
  const roads = new THREE.LineBasicMaterial({ color: '#777777', transparent: true, opacity: .23, depthWrite: false });
  structures.traverse(object => {
    if (object.isLineSegments) {
      object.material = object.name.startsWith('Surveyed') ? roads : edges;
    } else if (object.isMesh) {
      if (object.isInstancedMesh) object.instanceColor = null;
      object.material = object.parent === structures
        ? object.name.startsWith('NYC Building') ? shaded.buildings : shaded.land
        : shaded.bridges;
    }
  });
  modelScene.add(structures);

  const key = new THREE.DirectionalLight(0xffffff, 2.05);
  key.position.set(130, 300, -160);
  modelScene.add(key, new THREE.HemisphereLight(0xffffff, 0x4c4c4c, 1.25));

  const waterMaterial = new THREE.ShaderMaterial({
    vertexShader: /* glsl */`
      varying vec3 vModelWater;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.);
        vModelWater = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: /* glsl */`
      varying vec3 vModelWater;
      float grid(vec2 cell) {
        vec2 distanceToLine = abs(fract(cell - .5) - .5);
        vec2 gradient = max(fwidth(cell), vec2(.0001));
        vec2 antialiased = 1. - smoothstep(vec2(.1), vec2(1.), distanceToLine / gradient);
        return max(antialiased.x, antialiased.y);
      }
      void main() {
        float distanceToEye = distance(cameraPosition, vModelWater);
        float minor = grid(vModelWater.xz / 50.) * (1. - smoothstep(650., 1600., distanceToEye));
        float major = grid(vModelWater.xz / 200.) * (1. - smoothstep(1100., 4600., distanceToEye));
        float shade = mix(.008, .022, smoothstep(300., 3700., distanceToEye));
        gl_FragColor = vec4(vec3(shade + minor * .008 + major * .027), 1.);
        #include <colorspace_fragment>
      }`
  });
  const water = new THREE.Mesh(new THREE.PlaneGeometry(14000, 14000), waterMaterial);
  water.rotation.x = -Math.PI / 2;
  water.position.y = waterY;
  modelScene.add(water);

  return {
    resize(width, height) { renderer.setSize(width, height, false); },
    draw() { renderer.render(modelScene, camera); }
  };
}
