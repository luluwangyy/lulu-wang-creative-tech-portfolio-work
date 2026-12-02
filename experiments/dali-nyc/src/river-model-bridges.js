  function createRiverModelBridges(THREE,scene,city){
    const modelMaterial=new THREE.MeshStandardMaterial({color:'#a19ca0',roughness:.68,metalness:.14,flatShading:true,side:THREE.DoubleSide});
    const masonry=new THREE.MeshStandardMaterial({color:'#b4a99b',roughness:.88,flatShading:true});
    const outlineMaterial=new THREE.LineBasicMaterial({color:'#c5a591',opacity:.49,transparent:true,depthWrite:false});
    const group=new THREE.Group();group.name='East River suspension bridges';scene.add(group);
    const geometry=createWilliamsburgBridgeProxy({THREE});
    geometry.computeVertexNormals();
    const landmark=new THREE.Mesh(geometry,modelMaterial);
    landmark.name='Williamsburg Bridge – surveyed lattice';group.add(landmark);
    const lattice=new THREE.LineSegments(new THREE.EdgesGeometry(geometry,40),outlineMaterial);
    lattice.renderOrder=3;group.add(lattice);

    const boxes=[],stanchions=[],lineVertices=[];
    const unit=new THREE.Vector3(0,1,0),m=new THREE.Matrix4(),q=new THREE.Quaternion(),scale=new THREE.Vector3();
    const axis=new THREE.Vector3(),mid=new THREE.Vector3();
    function segment(a,b,w,d,list=boxes){
      axis.subVectors(b,a);const length=axis.length();
      if(length<.05)return;
      q.setFromUnitVectors(unit,axis.multiplyScalar(1/length));
      list.push(new THREE.Matrix4().compose(mid.addVectors(a,b).multiplyScalar(.5),q,scale.set(w,length,d)));
    }
    function rope(a,b,radius){
      lineVertices.push(a.x,a.y,a.z,b.x,b.y,b.z);
      segment(a,b,radius,radius);
    }
    for(const bridge of city.bridges??[]){
      if(!/Brooklyn|Manhattan/i.test(bridge.name)||bridge.towers.length<2||bridge.deck.length<2)continue;
      const granite=/Brooklyn/i.test(bridge.name);
      const [west,east]=bridge.towers;
      const w=new THREE.Vector3(west.xz[0],0,west.xz[1]),e=new THREE.Vector3(east.xz[0],0,east.xz[1]);
      const across=new THREE.Vector3().subVectors(e,w).normalize();
      const lateral=new THREE.Vector3(-across.z,0,across.x);
      const deck=bridge.deck.map(a=>new THREE.Vector3(...a));
      if(across.dot(new THREE.Vector3().subVectors(deck.at(-1),deck[0]))<0)deck.reverse();
      const half=granite?11.7:13.9;
      const width=half*2;
      for(let i=1;i<deck.length;i++){
        const a=deck[i-1],b=deck[i];
        // Roadway boxes are aligned along their surveyed centerlines.
        segment(a,b,4.2,width);
        for(const side of [-1,1]){
          const p=a.clone().addScaledVector(lateral,side*half);
          const q=b.clone().addScaledVector(lateral,side*half);
          p.y+=2.5;q.y+=2.5;rope(p,q,1.05);
        }
      }
      function heightAt(p){
        const v=new THREE.Vector3().subVectors(p,deck[0]).dot(across);
        for(let j=1;j<deck.length;j++){
          const high=new THREE.Vector3().subVectors(deck[j],deck[0]).dot(across);
          if(v>high)continue;
          const low=new THREE.Vector3().subVectors(deck[j-1],deck[0]).dot(across);
          return THREE.MathUtils.lerp(deck[j-1].y,deck[j].y,THREE.MathUtils.clamp((v-low)/Math.max(.1,high-low),0,1));
        }
        return deck.at(-1).y;
      }
      for(const [tower,p] of [[west,w],[east,e]]){
        const top=tower.topM;
        const deckY=heightAt(p);
        for(const side of [-1,1]){
          const footing=p.clone().addScaledVector(lateral,side*half);
          segment(footing.clone().setY(-2),footing.clone().setY(deckY+6),granite?13:9,granite?16:10,stanchions);
          segment(footing.clone().setY(deckY+4),footing.clone().setY(top),granite?8.4:5.1,granite?12.4:5.1,granite?stanchions:boxes);
          const cap=footing.clone().setY(top);
          segment(cap.clone().addScaledVector(across,-4.3),cap.clone().addScaledVector(across,4.3),2.0,8.9,granite?stanchions:boxes);
        }
        for(const fraction of (granite?[.79,.95]:[.32,.57,.94])){
          const high=deckY+(top-deckY)*fraction;
          const a=p.clone().addScaledVector(lateral,-half).setY(high),b=p.clone().addScaledVector(lateral,half).setY(high);
          segment(a,b,granite?10:3,granite?5:3,granite?stanchions:boxes);
          if(!granite){
            segment(a.clone().addScaledVector(unit,-11),b,2.2,2.2);
            segment(a,b.clone().addScaledVector(unit,-11),2.2,2.2);
          }
        }
        if(granite){
          const low=deckY+(top-deckY)*.58,high=deckY+(top-deckY)*.79;
          segment(p.clone().addScaledVector(lateral,-half).setY(low),p.clone().setY(high),9.7,4,stanchions);
          segment(p.clone().setY(high),p.clone().addScaledVector(lateral,half).setY(low),9.7,4,stanchions);
        }
      }
      const spans=[[deck[0],w,deck[0].y+6,west.topM],[w,e,west.topM,east.topM],[e,deck.at(-1),east.topM,deck.at(-1).y+6]];
      for(const [index,[a,b,ya,yb]] of spans.entries()){
        const count=index===1?26:15;
        for(const side of [-1,1]){
          let previous;
          for(let i=0;i<=count;i++){
            const t=i/count,p=a.clone().lerp(b,t).addScaledVector(lateral,side*half);
            const along=a.clone().lerp(b,t),deckY=heightAt(along);
            const h=index===1?THREE.MathUtils.lerp(ya,yb,t)-Math.min(ya-deckY-7,yb-deckY-7)*4*t*(1-t)
              : index===0?THREE.MathUtils.lerp(ya,yb,t*t):THREE.MathUtils.lerp(yb,ya,(1-t)*(1-t));
            p.y=Math.max(deckY+4,h);
            if(previous)rope(previous,p,1.30);
            if(i>0&&i<count&&p.y>deckY+5)rope(p.clone().setY(deckY+1),p,.43);
            previous=p;
          }
        }
      }
    }
    for(const [list,material] of [[boxes,modelMaterial],[stanchions,masonry]]){
      if(!list.length)continue;
      const batch=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),material,list.length);
      list.forEach((matrix,i)=>batch.setMatrixAt(i,matrix));
      batch.computeBoundingSphere();group.add(batch);
    }
    if(lineVertices.length){
      const outlines=new THREE.BufferGeometry();outlines.setAttribute('position',new THREE.Float32BufferAttribute(lineVertices,3));
      const wires=new THREE.LineSegments(outlines,outlineMaterial);wires.renderOrder=3;group.add(wires);
    }
    return {apply(view){
      const wire=view==='wire';
      modelMaterial.color.set(wire?'#243d4b':'#aaa0a0');masonry.color.set(wire?'#253e4b':'#b4a99b');
      outlineMaterial.color.set(wire?'#92d1dc':'#e1bfa4');outlineMaterial.opacity=wire?.87:.45;
    }};
  }
