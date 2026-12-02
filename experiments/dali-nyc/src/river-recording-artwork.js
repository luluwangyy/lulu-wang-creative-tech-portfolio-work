  // Coordinates follow the Foundation's 480 × 412 view of catalogue entry P 640.
  const LEFT_ELEPHANT={
    cropWidth:246,cropHeight:412,width:179,height:381,
    tower:`M68 0 Q64 -.4 65 3 L68 5 L65 9 L61 16 L59 21 L58 29 L57 34 L56 41 L57 46
      L54 50 L55 54 L52 58 L50 66 L50 70 L53 73 L57 75 L70 76 L74 75 L77 72 L76 66
      L75 62 L77 57 L75 53 L76 47 L75 43 L75 37 L76 30 L75 25 L77 19 L75 14 L71 8 L69 5 Q73 2 68 0 Z`,
    torso:`M24 118 Q24 112 25 107 L26 98 Q28 91 35 86 Q43 81 50 79 L62 78 Q74 77 80 82
      L82 76 L84 72 L87 71 L86 78 L91 73 L95 70 L95 76 L94 80 L96 85 L96 90 Q99 93 99 97
      Q101 99 99 103 Q104 106 107 101 L109 94 Q111 89 116 86 L119 86 L120 88 L117 91
      Q112 91 111 99 L108 108 Q105 113 101 114 L97 112 L100 108 L96 110 L94 105 L92 109
      L88 113 L84 113 L81 111 L79 119 L75 119 L72 115 L70 127 L68 134 L67 115 L64 118 L62 133
      L60 117 L56 121 L54 132 L53 114 L50 114 L47 123 L45 116 L43 119 L41 113 L38 113 L36 119
      L33 118 L31 126 L27 127 L26 120 Z`,
    legs:[
      [[26,112,6.5],[23,132,4.5],[18,157,4.1],[16.5,198,3.8],[12.2,237,3.5],[8.8,261,3.4],[5.6,292,2.8],[2.4,320,2.0],[-.4,358,2.1]],
      [[38,114,7],[35,134,4.6],[32.5,157,4],[34.4,188,3.1],[37,259,3.6],[40.5,304,3.6],[49,335,2.6],[59,368,2.0],[65,380,1.9]],
      [[65,115,6.4],[64.7,135,4.8],[63.2,159,3.6],[64.3,193,2.8],[63.5,236,2.7],[61.7,260,3.2],[66.7,282,3.1],[74.5,315,2.9],[82.4,347,2.2],[88.7,379,1.9]],
      [[76,113,6.0],[76.4,135,4.8],[75.6,158,3.5],[82.3,187,3.1],[90.8,221,2.8],[97.4,248,2.5],[103.2,269,2.9],[106.0,283,3.1],[124.7,306,1.8],[144,336,1.6],[156,350,1.7],[172.7,378,1.9]],
      [[102.5,106,2.7],[102.7,117,1.8],[102.4,138,1.1],[101.9,161,.5]]
    ]
  };

  function tracePigmentStroke(ctx,points){
    function outline(sign){
      return points.map(([x,y,width],i)=>{
        const before=points[Math.max(0,i-1)],after=points[Math.min(points.length-1,i+1)];
        const dx=after[0]-before[0],dy=after[1]-before[1];
        const off=sign*width*.5/Math.hypot(dx,dy);
        return [x+dy*off,y-dx*off];
      });
    }
    const contour=[...outline(1),...outline(-1).reverse()];
    ctx.beginPath();ctx.moveTo(...contour[0]);
    for(const [x,y] of contour.slice(1))ctx.lineTo(x,y);
    ctx.closePath();ctx.fill();
  }

  function paintEmptyPanel(panel,shape,maskWidth,maskHeight){
    const surface=document.createElement('canvas');
    surface.width=panel.width;surface.height=panel.height;
    const width=surface.width,height=surface.height;
    const ctx=surface.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(panel,0,0);
    const empty=ctx.getImageData(0,0,width,height),original=empty.data.slice();
    const matte=new Uint8Array(width*height);
    // Include the pigment just outside the narrow cutout stroke so a leg does not leave an outline.
    for(let y=0;y<maskHeight;y++){
      const pad=y>maskHeight*.42?6:4;
      for(let x=0;x<maskWidth;x++){
        if(shape[(y*maskWidth+x)*4+3]<30)continue;
        for(let dy=-pad;dy<=pad;dy++){
          const row=y+dy;if(row<0||row>=height)continue;
          const radius=Math.ceil(Math.sqrt(pad*pad-dy*dy));
          matte.fill(1,row*width+Math.max(0,x-radius),row*width+Math.min(width,x+radius+1));
        }
      }
    }
    function donor(y,x,dir){
      if(x<0||x>=width)return null;
      const rgb=[0,0,0];let count=0;
      for(let n=0;n<4;n++){
        const column=x+dir*n;
        if(column<0||column>=width||matte[y*width+column])break;
        for(let c=0;c<3;c++)rgb[c]+=original[(y*width+column)*4+c];
        count++;
      }
      return count?rgb.map(value=>value/count):null;
    }
    const upperSky=Math.round(height*.352);
    for(let y=0;y<upperSky;y++){
      const row=y*width,reference=donor(y,width-36,1);
      let first=0,last=width-1;
      while(first<width&&!matte[row+first])first++;
      while(last>first&&!matte[row+last])last--;
      if(first===width||!reference)continue;
      for(let x=Math.max(0,first-8);x<=Math.min(width-1,last+8);x++){
        const index=(row+x)*4;
        // Near the tower and torso the surrounding paint is open red sky.
        const difference=Math.abs(original[index]-reference[0])+
          .66*Math.abs(original[index+1]-reference[1])+.66*Math.abs(original[index+2]-reference[2]);
        if(difference>34)matte[row+x]=1;
      }
    }
    for(let y=0;y<height;y++){
      const row=y*width;
      const reference=donor(y,width-34,1);
      for(let start=0;start<width;){
        if(!matte[row+start]){start++;continue;}
        let end=start+1;
        while(end<width&&matte[row+end])end++;
        const left=donor(y,start-1,-1),right=donor(y,end,1),sample=left??right??reference;
        if(sample){
          const background=reference??sample;
          const redSky=y<upperSky;
          const safe=color=>{
            if(!color)return redSky?background:sample;
            if(!redSky)return color;
            return color.some((value,c)=>Math.abs(value-background[c])>16)?background:
              color.map((value,c)=>value*.38+background[c]*.62);
          };
          const a=safe(left),b=safe(right);
          for(let x=start;x<end;x++){
            const f=(x-start+1)/(end-start+1);
            const grainX=width-68+((x*13+y*7)&31),grain=(row+grainX)*4;
            for(let c=0;c<3;c++){
              const color=a[c]*(1-f)+b[c]*f;
              const texture=redSky&&end-start>11?Math.max(-4,Math.min(4,(original[grain+c]-background[c])*.33)):0;
              empty.data[(row+x)*4+c]=Math.round(color+texture);
            }
          }
        }
        start=end;
      }
    }
    ctx.putImageData(empty,0,0);
    return surface.toDataURL('image/png');
  }

  async function prepareRecordingArtwork(){
    const original=new Image();
    original.src='./assets/dali-p640.jpg';
    await original.decode();
    const design=LEFT_ELEPHANT,scaleX=original.naturalWidth/480,scaleY=original.naturalHeight/412;
    function create(width,height){
      const surface=document.createElement('canvas');
      surface.width=Math.round(width*scaleX);surface.height=Math.round(height*scaleY);
      return surface;
    }
    const artwork=create(design.cropWidth,design.cropHeight);
    artwork.getContext('2d').drawImage(original,0,0);

    const cutout=create(design.width,design.height),mask=create(design.width,design.height);
    const draw=cutout.getContext('2d',{willReadFrequently:true}),alpha=mask.getContext('2d',{willReadFrequently:true});
    draw.drawImage(original,0,0);
    alpha.scale(scaleX,scaleY);
    alpha.fill(new Path2D(design.tower));alpha.fill(new Path2D(design.torso));
    for(const leg of design.legs)tracePigmentStroke(alpha,leg);
    const image=draw.getImageData(0,0,cutout.width,cutout.height);
    const shape=alpha.getImageData(0,0,mask.width,mask.height).data;
    const cropped=image.data;
    for(let i=0;i<cropped.length;i+=4){
      const y=Math.floor((i/4)/cutout.width)/scaleY;
      const [r,g,b]=[cropped[i],cropped[i+1],cropped[i+2]];
      // Remove saturated red canvas pigment along the traced edges without recoloring the elephant.
      const excess=Math.max(0,Math.min(1,(r-Math.max(g,b)-54)/46));
      const vivid=Math.max(0,Math.min(1,(r-106)/75));
      const lower=Math.max(0,Math.min(1,(304-y)/49));
      cropped[i+3]=Math.round(shape[i+3]*(1-excess*vivid*lower));
    }
    draw.putImageData(image,0,0);
    return {panel:artwork.toDataURL('image/png'),silhouette:cutout.toDataURL('image/png'),
      emptyPanel:paintEmptyPanel(artwork,shape,mask.width,mask.height),
      width:artwork.width,height:artwork.height,figureWidth:cutout.width,figureHeight:cutout.height};
  }
