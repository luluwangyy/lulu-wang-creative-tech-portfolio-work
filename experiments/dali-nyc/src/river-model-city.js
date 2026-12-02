  function createRiverModelCity(THREE,scene,city,style){
    const stone=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.82,metalness:.03,flatShading:true,side:THREE.DoubleSide});
    stone.onBeforeCompile=shader=>{
      shader.uniforms.uModelWire=style;
      shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
        attribute vec2 aFacade; varying vec2 vFacade; varying vec3 vMapPos;
      `).replace('#include <begin_vertex>',`#include <begin_vertex>
        vFacade=aFacade; vMapPos=position;
      `);
      shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
        uniform float uModelWire; varying vec2 vFacade; varying vec3 vMapPos;
        float seam(float x,float threshold){
          return 1.-smoothstep(threshold,threshold+max(fwidth(x),.005),abs(fract(x+.5)-.5));
        }
      `).replace('#include <color_fragment>',`#include <color_fragment>
        float facade=step(0.,vFacade.y);
        float dist=length(cameraPosition-vMapPos);
        vec2 cell=vec2(vFacade.x*.197,vFacade.y*.24);
        float detail=1.-smoothstep(500.,3150.,dist);
        vec2 local=fract(cell);
        float window=smoothstep(.145,.26,local.x)*(1.-smoothstep(.66,.84,local.x));
        window*=smoothstep(.18,.32,local.y)*(1.-smoothstep(.67,.80,local.y));
        float masonry=seam(cell.y,.025)*.09+seam(cell.x,.021)*.062;
        float roof=1.-facade;
        float scoring=seam(vMapPos.x/28.,.006)*.05+seam(vMapPos.z/28.,.006)*.05;
        vec3 model=diffuseColor.rgb*(1.-facade*(window*.28+masonry)*detail-roof*scoring);
        vec3 underlay=mix(vec3(.028,.057,.074),vec3(.075,.149,.177),clamp(dot(model,vec3(.32,.54,.14)),.0,1.));
        underlay+=vec3(.031,.071,.083)*(facade*(seam(vFacade.x*.077,.02)+seam(vFacade.y*.075,.014))*detail);
        diffuseColor.rgb=mix(model,underlay,uModelWire);
      `);
    };
    const vertices=[],colors=[],details=[],edges=[];
    const keep=new Set(city.landmarks.map(landmark=>Number(landmark.bin??landmark.BIN)));
    const tileColor=['#b0a6a1','#a99e9a','#9e9ca1','#c0b1a2','#a89e96','#b5aba6','#b5a8a4','#9a9da1','#b3a49e'].map(v=>new THREE.Color(v));
    const capColor=new THREE.Color(),roofTint=new THREE.Color('#d6c6b8');

    function point(data,x,y,z,color,u,v){
      data.vertices.push(x,y,z);data.colors.push(color.r,color.g,color.b);data.details.push(u,v);
    }
    function outline(list,a,b,y){list.push(a[0],y,a[1],b[0],y,b[1]);}
    function wall(data,a,b,low,high,color,detail){
      const run=Math.hypot(b[0]-a[0],b[1]-a[1]),level=detail?0:-1;
      point(data,a[0],low,a[1],color,0,level);point(data,b[0],low,b[1],color,run,level);
      point(data,b[0],high,b[1],color,run,detail?high-low:-1);
      point(data,a[0],low,a[1],color,0,level);point(data,b[0],high,b[1],color,run,detail?high-low:-1);
      point(data,a[0],high,a[1],color,0,detail?high-low:-1);
    }
    function cap(data,rings,height,color){
      const contours=rings.map(loop=>loop.map(([x,z])=>new THREE.Vector2(x,-z)));
      const points=rings.flat();
      for(const triangle of THREE.ShapeUtils.triangulateShape(contours[0],contours.slice(1))){
        for(const i of triangle){const [x,z]=points[i];point(data,x,height,z,color,x,-1);}
      }
    }
    function parcel(data,rings,bottom,top,color,topping,lattice,facades){
      if(!rings[0]||rings[0].length<3)return;
      cap(data,rings,top,topping);
      for(const ring of rings){
        for(let i=0;i<ring.length;i++){
          const a=ring[i],b=ring[(i+1)%ring.length];
          wall(data,a,b,bottom,top,color,facades);
          if(!lattice)continue;
          outline(lattice,a,b,top+.055);
          lattice.push(a[0],bottom,a[1],a[0],top+.055,a[1]);
        }
      }
    }
    function packed(data,material){
      const geometry=new THREE.BufferGeometry();
      geometry.setAttribute('position',new THREE.Float32BufferAttribute(data.vertices,3));
      geometry.setAttribute('color',new THREE.Float32BufferAttribute(data.colors,3));
      geometry.setAttribute('aFacade',new THREE.Float32BufferAttribute(data.details,2));
      geometry.computeVertexNormals();geometry.computeBoundingSphere();
      return new THREE.Mesh(geometry,material);
    }
    const structures={vertices,colors,details},terrain={vertices:[],colors:[],details:[]};
    const fill=new THREE.Color('#8d9294'),slab=new THREE.Color('#767f86');
    const coastalEdges=[];
    for(const row of city.land){
      parcel(terrain,row.rings,-1.75,1.0,slab,fill,null,false);
    }
    const parkColor=new THREE.Color('#738073');
    for(const row of city.parks)if(row.rings[0]?.length>=3)cap(terrain,row.rings,1.12,parkColor);
    const pierColor=new THREE.Color('#aca094'),pierSide=new THREE.Color('#7e7d7b');
    for(const row of city.hydroStructures){
      if(row.rings[0]?.length<3)continue;
      const top=Math.max(1.5,Math.min(8,row.elevationM||0));
      parcel(terrain,row.rings,-.28,top,pierSide,pierColor,coastalEdges,false);
    }
    for(const row of city.shorelines??[]){
      for(let i=1;i<row.line.length;i++)outline(coastalEdges,row.line[i-1],row.line[i],1.18);
    }

    // The opening follows the lower construction profile of the riverfront in the original scene.
    const constructionHeight=new Map([[3418297,46],[3425676,50]]);
    const constructionClay=new THREE.Color('#ad8971');
    for(const [base,roof,rings,bin] of city.buildings){
      if(keep.has(Number(bin))||roof<2.3||!rings[0]?.length)continue;
      const index=Math.abs(Math.imul(Number(bin)||Math.round(rings[0][0][0]*100),2654435761));
      const color=tileColor[index%tileColor.length];
      const low=.96,inProgress=constructionHeight.get(Number(bin));
      const high=Math.max(.95,base)+(inProgress??roof);
      const distance=Math.hypot(rings[0][0][0]+140,rings[0][0][1]-170);
      capColor.copy(color).lerp(roofTint,roof>55?.29:.18);
      parcel(structures,rings,low,high,color,capColor,roof>=21||distance<1030?edges:null,true);
      if(roof>25&&distance<1850&&rings[0].length<19){
        const center=rings[0].reduce(([x,z],[a,b])=>[x+a/rings[0].length,z+b/rings[0].length],[0,0]);
        const lx=4+(index%11)*.56,lz=3+(index%7)*.63;
        const rooftop=[[-lx,-lz],[lx,-lz],[lx,lz],[-lx,lz]].map(([x,z])=>[center[0]+x,center[1]+z]);
        parcel(structures,[rooftop],high+.04,high+(inProgress?11:2.55)+(index%4),inProgress?constructionClay:color,capColor,inProgress?edges:null,false);
      }
    }

    const WTC='One World Trade Center';
    const identify=(a,b)=>a.toLowerCase().includes(b.toLowerCase());
    const stoneGlass=new THREE.Color('#a5bac5'),steel=new THREE.Color('#bec9c9');
    function polygonRing(x,z,r,y,angle=0){
      return Array.from({length:4},(_,i)=>[x+r*Math.cos(angle+i*Math.PI/2),y,z+r*Math.sin(angle+i*Math.PI/2)]);
    }
    function profile(a,b,tone){
      for(let i=0;i<a.length;i++){
        const j=(i+1)%a.length;
        for(const [v,u] of [[a[i],0],[a[j],25],[b[j],25],[a[i],0],[b[j],25],[b[i],0]]){
          point(structures,...v,tone,u,v[1]);
        }
        edges.push(...a[i],...b[i],...b[i],...b[j]);
      }
    }
    for(const landmark of city.landmarks){
      const [x,z]=landmark.xz;
      const name=landmark.name;
      const top=(landmark.heightM??landmark.roofM??100)+(landmark.baseM??1);
      if(identify(name,WTC)){
        const lobby=polygonRing(x,z,42,1,Math.PI/4),shoulder=polygonRing(x,z,42,60,Math.PI/4);
        const upper=polygonRing(x,z,29,top);
        profile(lobby,shoulder,steel);
        for(let i=0;i<4;i++){
          const j=(i+1)%4;
          for(const [v,u] of [[shoulder[i],0],[shoulder[j],42],[upper[j],19],[shoulder[i],0],[upper[j],19],[upper[i],12]]){
            point(structures,...v,stoneGlass,u,v[1]-60);
          }
          edges.push(...shoulder[i],...upper[i],...shoulder[i],...upper[j]);
        }
        cap(structures,[upper.map(([a,,b])=>[a,b])],top,steel);
        const bands=[[top,7.3],[top+12,6.5],[top+36,4.35],[top+75,2.6],[landmark.spireM??541,0.42]];
        for(let i=1;i<bands.length;i++)profile(polygonRing(x,z,bands[i-1][1],bands[i-1][0]),polygonRing(x,z,bands[i][1],bands[i][0]),steel);
        continue;
      }
      const stepped=identify(name,'56 Leonard');
      const bandCount=stepped?20:12;
      const width=stepped?17:22,depth=stepped?15:18;
      for(let i=0;i<bandCount;i++){
        const y=1+i*(top-1)/bandCount,next=1+(i+1)*(top-1)/bandCount;
        const dx=stepped?Math.sin(i*1.46)*width*.34:Math.sin(i*.91)*3;
        const dz=stepped?Math.cos(i*1.57)*depth*.38:0;
        const size=1+(stepped? .14 : .05)*Math.sin(i*1.26);
        const ring=[[-width,-depth],[width,-depth],[width,depth],[-width,depth]].map(([a,b])=>[x+a*size+dx,z+b*size+dz]);
        parcel(structures,[ring],y,next,stoneGlass,steel,edges,true);
      }
    }

    const building=packed(structures,stone);building.name='NYC Building Footprints and authored landmarks';
    const ground=packed(terrain,stone);ground.name='NYC historical shoreline, land, and parks';
    const cityEdgesMaterial=new THREE.LineBasicMaterial({color:'#8e7880',transparent:true,opacity:.30,depthWrite:false,fog:true});
    const shoreMaterial=new THREE.LineBasicMaterial({color:'#c1b4a5',transparent:true,opacity:.46,depthWrite:false,fog:true});
    function lines(points,material,name){
      const geometry=new THREE.BufferGeometry();
      geometry.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
      const line=new THREE.LineSegments(geometry,material);line.name=name;
      line.renderOrder=3;
      return line;
    }
    const contours=lines(edges,cityEdgesMaterial,'Building perimeter and height edges');
    const shores=lines(coastalEdges,shoreMaterial,'Shoreline and pier edges');
    const streets=[];
    for(const row of city.roads??[]){
      for(let i=1;i<row.line.length;i++)outline(streets,row.line[i-1],row.line[i],1.12);
    }
    const streetMaterial=new THREE.LineBasicMaterial({color:'#68777e',transparent:true,opacity:.43,depthWrite:false});
    const roads=lines(streets,streetMaterial,'Surveyed approaches and greenways');
    function includesPoint(polygon,x,z){
      let inside=false;
      for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
        const [a,b]=polygon[i],[c,d]=polygon[j];
        if((b>z)!==(d>z)&&x<(c-a)*(z-b)/(d-b)+a)inside=!inside;
      }
      return inside;
    }
    const trees=[];
    const fr=(n)=>n-Math.floor(n);
    for(const {rings} of city.parks){
      const outer=rings[0];
      const xList=outer.map(p=>p[0]),zList=outer.map(p=>p[1]);
      for(let x=Math.floor(Math.min(...xList)/23)*23;x<Math.max(...xList);x+=23){
        for(let z=Math.floor(Math.min(...zList)/23)*23;z<Math.max(...zList);z+=23){
          const seed=fr(Math.sin(x*.09+z*.047)*19418.42);
          const a=x+5+seed*13,b=z+3+fr(seed*74.2)*15;
          if(seed>.28&&includesPoint(outer,a,b)&&rings.slice(1).every(r=>!includesPoint(r,a,b)))trees.push([a,b,seed]);
        }
      }
    }
    const treeMaterial=new THREE.MeshStandardMaterial({color:'#8c9990',flatShading:true,roughness:.93});
    const crowns=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,1),treeMaterial,trees.length);
    const treeDummy=new THREE.Object3D(),tint=new THREE.Color();
    for(const [i,[x,z,seed]] of trees.entries()){
      treeDummy.position.set(x,3.4+seed*1.6,z);treeDummy.rotation.y=seed*12;
      treeDummy.scale.set(2.7+seed*2.1,2.4+seed*2.8,2.7+seed*2.1);
      treeDummy.updateMatrix();crowns.setMatrixAt(i,treeDummy.matrix);
      tint.setHSL(.18+seed*.07,.12+seed*.13,.49+seed*.13);crowns.setColorAt(i,tint);
    }
    crowns.name='Modeled park canopy';
    scene.add(ground,building,contours,shores,roads,crowns);
    return {structures:city.buildings.length, apply(view){
      const wire=view==='wire';
      cityEdgesMaterial.color.set(wire?'#8cc1d0':'#776369');
      cityEdgesMaterial.opacity=wire?.81:.28;
      shoreMaterial.color.set(wire?'#81cfdd':'#e4c9ad');
      shoreMaterial.opacity=wire?.84:.59;
      streetMaterial.color.set(wire?'#5c9dab':'#68777e');
      treeMaterial.color.set(wire?'#5a98a6':'#8c9990');
      treeMaterial.wireframe=wire;
    }};
  }
