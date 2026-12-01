/* N E X T E R R A  ·  deterministic, dependency-free WebGL city */
(function () {
  'use strict';

  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const mix = (a, b, t) => a + (b - a) * t;
  const color = (hex) => [(hex >> 16 & 255) / 255, (hex >> 8 & 255) / 255, (hex & 255) / 255];
  const C = {
    body: color(0x416578), light: color(0x87a9b7), edge: color(0xa9d4d9),
    dark: color(0x102c3c), base: color(0x143a4b), teal: color(0x2cf2e6),
    cyan: color(0x66dfff), blue: color(0x438aff), amber: color(0xffbc66),
    window: color(0x53a9b7), off: color(0x193c4b)
  };
  const identity = () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  function perspective(fov, aspect, near, far, offset) {
    const f = 1 / Math.tan(fov / 2), nf = 1 / (near - far);
    return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, offset || 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
  }
  function lookAt(eye, target) {
    let z = eye.map((v, i) => v - target[i]);
    const zl = Math.hypot(...z); z = z.map(v => v / zl);
    let x = [z[2], 0, -z[0]], xl = Math.hypot(...x); x = x.map(v => v / xl);
    const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
    return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0,
      -x.reduce((s, v, i) => s + v * eye[i], 0), -y.reduce((s, v, i) => s + v * eye[i], 0), -z.reduce((s, v, i) => s + v * eye[i], 0), 1]);
  }
  function rotateY(a) { const s = Math.sin(a), c = Math.cos(a); return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]); }
  function seeded(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }

  class Geometry {
    constructor() { this.v = []; this.l = []; }
    vertex(p, n, c, e) { this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2], e || 0); }
    tri(a, b, c, col, emission, normal) {
      let n = normal;
      if (!n) {
        const u = b.map((v, i) => v - a[i]), v = c.map((v, i) => v - a[i]);
        n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        const len = Math.hypot(...n) || 1; n = n.map(x => x / len);
      }
      this.vertex(a, n, col, emission); this.vertex(b, n, col, emission); this.vertex(c, n, col, emission);
    }
    quad(a, b, c, d, col, e, n) { this.tri(a, b, c, col, e, n); this.tri(a, c, d, col, e, n); }
    line(a, b, col, alpha) { for (const p of [a, b]) this.l.push(...p, ...col, alpha === undefined ? 1 : alpha); }
    box(x, y, z, w, h, d, col, e) {
      const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2, y1 = y + h;
      this.quad([x0,y,z1],[x1,y,z1],[x1,y1,z1],[x0,y1,z1],col,e,[0,0,1]);
      this.quad([x1,y,z0],[x0,y,z0],[x0,y1,z0],[x1,y1,z0],col,e,[0,0,-1]);
      this.quad([x1,y,z1],[x1,y,z0],[x1,y1,z0],[x1,y1,z1],col,e,[1,0,0]);
      this.quad([x0,y,z0],[x0,y,z1],[x0,y1,z1],[x0,y1,z0],col,e,[-1,0,0]);
      this.quad([x0,y1,z1],[x1,y1,z1],[x1,y1,z0],[x0,y1,z0],col,e,[0,1,0]);
    }
    prism(x, y, z, w, h, d, col, bevel, taper) {
      const b = bevel || Math.min(w, d) * .16, t = taper === undefined ? 1 : taper;
      const p = [[-w/2+b,-d/2],[w/2-b,-d/2],[w/2,-d/2+b],[w/2,d/2-b],[w/2-b,d/2],[-w/2+b,d/2],[-w/2,d/2-b],[-w/2,-d/2+b]];
      for (let i = 0; i < p.length; i++) {
        const q = p[i], r = p[(i + 1) % p.length];
        const a = [x+q[0],y,z+q[1]], b = [x+r[0],y,z+r[1]], c = [x+r[0]*t,y+h,z+r[1]*t], d0 = [x+q[0]*t,y+h,z+q[1]*t];
        const shade = i % 2 ? col.map(v => v * 1.18) : col;
        this.quad(a, d0, c, b, shade, 0);
        this.tri([x,y+h,z],c,d0,col.map(v=>Math.min(1,v*1.22)),0,[0,1,0]);
      }
    }
    cylinder(x,y,z,r,h,col,segments,r2,emission) {
      const n = segments || 48, rt = r2 === undefined ? r : r2;
      for (let i=0;i<n;i++) {
        const a=i/n*TAU,b=(i+1)/n*TAU, ca=Math.cos(a),sa=Math.sin(a),cb=Math.cos(b),sb=Math.sin(b);
        const p=[x+ca*r,y,z+sa*r],q=[x+cb*r,y,z+sb*r],p1=[x+ca*rt,y+h,z+sa*rt],q1=[x+cb*rt,y+h,z+sb*rt];
        this.quad(p,p1,q1,q,col,emission,[Math.cos((a+b)/2),0,Math.sin((a+b)/2)]);
        this.tri([x,y+h,z],q1,p1,col,emission,[0,1,0]);
      }
    }
    ring(x,y,z,r,width,col,e,start,end,segments,tilt) {
      const a0=start===undefined?0:start,a1=end===undefined?TAU:end,n=segments||96, tr=tilt||0;
      const pt=(a,rr)=>[x+Math.cos(a)*rr,y+Math.sin(a)*rr*Math.sin(tr),z+Math.sin(a)*rr*Math.cos(tr)];
      const normal=[0,Math.cos(tr),-Math.sin(tr)];
      for(let i=0;i<n;i++) {const a=a0+(a1-a0)*i/n,b=a0+(a1-a0)*(i+1)/n;this.quad(pt(a,r-width/2),pt(b,r-width/2),pt(b,r+width/2),pt(a,r+width/2),col,e,normal);}
    }
    torus(x,y,z,r,tube,col,e,tilt,arc,segments) {
      const n=segments||96,m=6,tr=tilt||0,end=arc||TAU;
      const p=(a,b)=>{const rr=r+Math.cos(b)*tube,xx=Math.cos(a)*rr,yy=Math.sin(b)*tube,zz=Math.sin(a)*rr;return[x+xx,y+yy*Math.cos(tr)-zz*Math.sin(tr),z+yy*Math.sin(tr)+zz*Math.cos(tr)];};
      for(let i=0;i<n;i++) for(let j=0;j<m;j++) {const a=i/n*end,b=(i+1)/n*end,c=j/m*TAU,d=(j+1)/m*TAU;this.quad(p(a,c),p(b,c),p(b,d),p(a,d),col,e);}
    }
  }

  function windows(g, rng, x, y, z, w, h, d, hue, density) {
    const rows=Math.floor((h-.3)/.43), columnsX=Math.max(1,Math.floor((w-.22)/.28)),columnsZ=Math.max(1,Math.floor((d-.22)/.28));
    for(let face=0;face<4;face++) {
      const columns=face<2?columnsX:columnsZ,span=face<2?w:d;
      for(let row=0;row<rows;row++) for(let col=0;col<columns;col++) {
        const lit=rng()<(density||.59), pos=(col-(columns-1)/2)*(span-.32)/columns,py=y+.3+row*.43;
        const cw=Math.min(.16,(span-.32)/columns*.6),ch=.105;
        const cc=lit?hue.map(v=>v*(.48+rng()*.48)):C.off,em=lit?.8:0;
        if(face===0) g.quad([x+pos-cw/2,py,z+d/2+.009],[x+pos+cw/2,py,z+d/2+.009],[x+pos+cw/2,py+ch,z+d/2+.009],[x+pos-cw/2,py+ch,z+d/2+.009],cc,em,[0,0,1]);
        if(face===1) g.quad([x+pos+cw/2,py,z-d/2-.009],[x+pos-cw/2,py,z-d/2-.009],[x+pos-cw/2,py+ch,z-d/2-.009],[x+pos+cw/2,py+ch,z-d/2-.009],cc,em,[0,0,-1]);
        if(face===2) g.quad([x+w/2+.009,py,z+pos+cw/2],[x+w/2+.009,py,z+pos-cw/2],[x+w/2+.009,py+ch,z+pos-cw/2],[x+w/2+.009,py+ch,z+pos+cw/2],cc,em,[1,0,0]);
        if(face===3) g.quad([x-w/2-.009,py,z+pos-cw/2],[x-w/2-.009,py,z+pos+cw/2],[x-w/2-.009,py+ch,z+pos+cw/2],[x-w/2-.009,py+ch,z+pos-cw/2],cc,em,[-1,0,0]);
      }
    }
  }
  function tower(g,rng,x,z,w,d,h,style,hue) {
    const y=.23;
    g.prism(x,.08,z,w*1.18,.22,d*1.18,C.dark,.12);
    g.prism(x,y,z,w,h,d,style===2?C.light:C.body);
    windows(g,rng,x,y,z,w,h,d,hue,.59);
    g.prism(x,y+h,z,w,.32,d,C.light,.12,.79);
    g.prism(x,y+h+.32,z,w*.7,.16,d*.7,C.dark,.06);
    if(style%3===0) {
      g.box(x-w*.34,y,z+d/2+.015,.035,h,.025,C.edge,.25);
      g.box(x+w*.34,y,z+d/2+.015,.027,h,.025,hue,.8);
      g.box(x-w/2-.01,y,z-d*.32,.025,h,.04,hue,.7);
    }
    if(style%3===1) for(let yy=y+1.7;yy<y+h;yy+=1.7) {
      g.prism(x,yy,z,w*1.025,.07,d*1.025,C.edge,.11);
      g.line([x-w*.37,yy+.08,z+d*.51],[x+w*.37,yy+.08,z+d*.51],hue,.85);
    }
    if(style%3===2) {
      g.prism(x,y+h+.48,z,w*.45,.4,d*.45,C.body,.07,.7);
      g.cylinder(x,y+h+.88,z,.025,.6,hue,6,.012,.9);
    }
    if(h>5) {
      g.box(x+w*.28,y+h+.34,z,.08,.3,.08,C.amber,1);
      g.line([x-w*.42,y+h+.08,z-d*.42],[x+w*.42,y+h+.08,z-d*.42],hue,1);
    }
  }

  function makeCity(district) {
    const g=new Geometry(), orbit=new Geometry(), ships=new Geometry(),rng=seeded(district==='core'?68152:district==='energy'?98721:47124);
    const hue=district==='energy'?C.teal:district==='orbital'?C.blue:C.cyan;
    let buildings=1;
    // The city is constructed on a layered titanium island, with inset service decks.
    g.cylinder(0,-1.15,0,10.75,.42,C.dark,128,10.95);
    g.cylinder(0,-.73,0,10.95,.3,C.base,128,11.12);
    g.cylinder(0,-.43,0,11.12,.38,C.dark,128,10.9);
    g.cylinder(0,-.05,0,10.9,.1,C.base,128,10.9);
    g.torus(0,-.78,0,10.94,.024,hue,.9,0,TAU,128);
    g.torus(0,-.05,0,10.93,.018,hue,.9,0,TAU,128);
    g.ring(0,.064,0,10.2,.045,C.window,.6);
    for(let i=0;i<48;i++) {
      const a=i/48*TAU;
      g.ring(0,.07,0,10.56,.12,i%4===0?C.amber:C.cyan,.8,a,a+.025,2);
      if(i%4===0) {
        const x=Math.cos(a)*10.7,z=Math.sin(a)*10.7;
        g.box(x,-.48,z,.15,.35,.15,C.light,0);
      }
    }
    // Three concentric avenues and six broad radial passages.
    for(const r of [2.5,5.1,7.6,9.8]) {
      g.ring(0,.065,0,r,.28,C.dark,0);
      g.ring(0,.073,0,r-.17,.018,hue,.65);
      g.ring(0,.073,0,r+.17,.018,hue,.45);
      for(let i=0;i<36;i++) { const a=i/36*TAU; g.ring(0,.074,0,r,.018,C.light,.35,a,a+.025,2); }
    }
    for(let i=0;i<6;i++) {
      const a=i/6*TAU,c=Math.cos(a),s=Math.sin(a),u=[c,0,s],v=[-s,0,c];
      const p=(r,w)=>[u[0]*r+v[0]*w,.076,u[2]*r+v[2]*w];
      g.quad(p(1.8,-.21),p(10.2,-.21),p(10.2,.21),p(1.8,.21),C.dark,0,[0,1,0]);
      g.line(p(1.8,-.21),p(10.2,-.21),hue,.9);g.line(p(1.8,.21),p(10.2,.21),hue,.65);
      for(let j=3;j<10;j+=.55) g.line(p(j,-.015),p(j+.18,-.015),C.edge,.45);
    }
    g.cylinder(0,.08,0,2.12,.22,C.dark,64,2.03);
    g.ring(0,.305,0,1.94,.045,hue,.9);
    g.ring(0,.31,0,1.8,.018,C.amber,.7);

    if(district==='energy') {
      // A faceted reactor core, surrounded by capacitors and luminous cooling collars.
      g.cylinder(0,.3,0,1.28,5.7,C.body,12,1.07);
      g.cylinder(0,6,0,1.07,1.4,C.light,12,.65);
      g.cylinder(0,7.4,0,.65,2.5,C.dark,12,.45);
      for(let yy=.9;yy<9.8;yy+=.58) g.torus(0,yy,0,yy<6?1.15:.57,.037,hue,.95,0,TAU,48);
      for(let i=0;i<6;i++) {const a=i/6*TAU,x=Math.cos(a)*1.1,z=Math.sin(a)*1.1;g.box(x,.5,z,.055,5.6,.055,C.edge,.5);}
      g.cylinder(0,9.9,0,.45,1.1,hue,12,.15,.7);
      g.cylinder(0,11,0,.04,2.5,C.light,8,.015,.35);
      for(let i=0;i<4;i++) {
        const a=i/4*TAU+.6,x=Math.cos(a)*3.4,z=Math.sin(a)*3.4;
        g.cylinder(x,.1,z,.85,.5,C.dark,32,.95);g.cylinder(x,.6,z,.95,3.7,C.body,32,.68);
        g.cylinder(x,4.3,z,.68,.4,C.light,32,.85);g.ring(x,4.71,z,.63,.17,hue,1);
        for(let yy=1;yy<4.4;yy+=.6) g.torus(x,yy,z,.91-(yy-.6)*.07,.025,hue,.8,0,TAU,32);
        buildings++;
      }
    } else {
      // The central tower is a three-part split spire, with exposed illuminated seams.
      tower(g,rng,0,0,1.5,1.4,12.9,2,hue);
      g.prism(-.77,.31,.06,.62,10.5,1.25,C.light,.12);
      windows(g,rng,-.77,.31,.06,.62,10.5,1.25,hue,.55);
      g.prism(.78,.31,-.08,.64,11.7,1.1,C.light,.12);
      windows(g,rng,.78,.31,-.08,.64,11.7,1.1,hue,.62);
      g.box(.41,.36,.718,.055,12.4,.025,hue,1);
      g.box(-.42,.36,.718,.035,12.4,.025,hue,.8);
      g.prism(0,13.62,0,1.1,1.35,1.02,C.light,.13,.13);
      g.cylinder(0,14.95,0,.035,2.15,C.edge,8,.012,.5);
      g.cylinder(0,16.96,0,.065,.17,hue,8,.025,1);
      for(let yy of [4.7,8.8,12.6]) {
        g.prism(0,yy,0,2.03,.12,1.62,C.edge,.17);
        g.line([-1.0,yy+.12,.82],[1.0,yy+.12,.82],hue,.9);
      }
    }

    const rings=district==='energy'?[{r:6.3,n:11},{r:8.65,n:15}]:[{r:3.6,n:7},{r:6.2,n:12},{r:8.65,n:17}];
    rings.forEach((ring,ringIndex)=>{
      for(let i=0;i<ring.n;i++) {
        const a=i/ring.n*TAU+.28+ringIndex*.17;
        // Wide avenues stay legible as gaps in the skyline.
        if(Math.abs(Math.sin(a*3))<.16) continue;
        const x=Math.cos(a)*ring.r,z=Math.sin(a)*ring.r;
        const base=ringIndex===0?6.9:ringIndex===1?4.2:2.2;
        const h=(base+rng()*2.8)*(district==='orbital'?.9:district==='energy'?.76:1);
        const w=.65+rng()*.65,d=.7+rng()*.62;
        tower(g,rng,x,z,w,d,h,i+ringIndex,hue);buildings++;
        // Roof ventilation and tiny service ducts make the scale read architecturally.
        if(i%2===0) {g.box(x+w*.14,h+.75,z,.22,.14,.25,C.dark,0);g.box(x-w*.2,h+.75,z,.1,.08,.3,C.light,0);}
        if(i%4===0) {
          const px=x*.89,pz=z*.89;g.cylinder(px,.1,pz,.3,.08,C.dark,20);g.ring(px,.19,pz,.27,.025,C.amber,.7,0,TAU,24);
        }
      }
    });
    // Low, articulated utility blocks, landscaped light wells, and landing pads.
    for(let i=0;i<26;i++) {
      const a=rng()*TAU,r=8.4+rng()*1.6,x=Math.cos(a)*r,z=Math.sin(a)*r;
      g.prism(x,.1,z,.4+rng()*.5,.25+rng()*.6,.45+rng()*.45,C.body,.08);
      g.box(x,.12,z+.25,.2,.025,.025,hue,.75);
    }
    for(const a of [1.3,3.6,5.4]) {
      const x=Math.cos(a)*9,z=Math.sin(a)*9;
      g.cylinder(x,.12,z,.62,.06,C.dark,32);g.ring(x,.19,z,.5,.028,C.amber,.9,0,TAU,40);
      g.box(x-.11,.2,z,.025,.015,.32,C.edge,.65);g.box(x+.11,.2,z,.025,.015,.32,C.edge,.65);g.box(x,.2,z,.22,.015,.025,C.edge,.65);
    }

    const orbitalY=district==='orbital'?12.9:district==='energy'?11.2:11.9;
    const orbitalR=district==='orbital'?4.4:2.8;
    orbit.torus(0,orbitalY,0,orbitalR,.095,C.body,0,.25,TAU,120);
    orbit.torus(0,orbitalY+.035,0,orbitalR+.07,.024,hue,1,.25,TAU,120);
    orbit.torus(0,orbitalY-.035,0,orbitalR-.07,.019,C.edge,.75,.25,TAU,120);
    for(let i=0;i<12;i++) {
      const a=i/12*TAU,x=Math.cos(a)*orbitalR,z=Math.sin(a)*orbitalR;
      orbit.box(x,orbitalY-z*Math.sin(.25)-.05,z*Math.cos(.25),.17,.13,.17,i%3===0?C.amber:C.dark,i%3===0?.85:0);
    }
    orbit.ring(0,orbitalY,0,orbitalR+.35,.025,hue,.55,0,TAU,120,-.25);
    // Long sky-lanes establish scale around the independent city platform.
    g.ring(0,5.2,0,11.7,.012,C.cyan,.3,.15,TAU-.8,128,.04);
    g.ring(0,7.2,0,9.8,.009,C.blue,.28,2.4,5.5,80,.07);
    for(let i=0;i<5;i++) {
      const a=i/5*TAU,r=i%2?8:11.6,y=i%2?6.7:5.3,x=Math.cos(a)*r,z=Math.sin(a)*r;
      ships.prism(x,y,z,.34,.10,.15,C.light,.035);
      ships.box(x,y+.02,z+.085,.15,.03,.025,hue,1);
      ships.box(x+.16,y+.025,z,.035,.035,.07,C.amber,1);
      for(let j=0;j<9;j++) {
        const a0=a-(j+1)*.011,a1=a-j*.011;
        ships.line([Math.cos(a0)*r,y+.03,Math.sin(a0)*r],[Math.cos(a1)*r,y+.03,Math.sin(a1)*r],hue,(1-j/9)*.6);
      }
    }
    return {g,orbit,ships,buildings};
  }

  function shaderProgram(gl, vertex, fragment) {
    const sh=(type,source)=>{const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)){const err=gl.getShaderInfoLog(s);gl.deleteShader(s);throw Error(err);}return s;};
    const v=sh(gl.VERTEX_SHADER,vertex),f=sh(gl.FRAGMENT_SHADER,fragment),p=gl.createProgram();gl.attachShader(p,v);gl.attachShader(p,f);gl.linkProgram(p);gl.deleteShader(v);gl.deleteShader(f);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));return p;
  }
  const meshVS=`
    attribute vec3 aPosition; attribute vec3 aNormal; attribute vec3 aColor; attribute float aEmission;
    uniform mat4 uProjection,uView,uModel; uniform vec3 uEye;
    varying vec3 vNormal,vColor,vPosition; varying float vEmission,vDepth;
    void main(){vec4 p=uModel*vec4(aPosition,1.0);vec4 view=uView*p;vPosition=p.xyz;vNormal=mat3(uModel)*aNormal;vColor=aColor;vEmission=aEmission;vDepth=-view.z;gl_Position=uProjection*view;}`;
  const meshFS=`precision highp float;
    varying vec3 vNormal,vColor,vPosition;varying float vEmission,vDepth;uniform vec3 uEye,uFog;uniform float uDawn;
    void main(){vec3 n=normalize(vNormal),view=normalize(uEye-vPosition);vec3 light=normalize(vec3(-.65,.9,.4));
      float key=max(dot(n,light),0.0),fill=max(dot(n,normalize(vec3(.5,.35,-.7))),0.0);
      float rim=pow(1.0-max(dot(n,view),0.0),3.0);float spec=pow(max(dot(n,normalize(light+view)),0.0),38.0);
      vec3 lit=vColor*(.36+key*.72+fill*.26)+vec3(.18,.34,.4)*rim*.20+vec3(.5,.75,.8)*spec*.24;
      lit+=vec3(.18,.075,.022)*uDawn*key;vec3 c=mix(lit,vColor*1.15,min(vEmission,1.0));
      float fog=1.0-exp(-max(vDepth-18.0,0.0)*.013);c=mix(c,uFog,fog*.66);
      gl_FragColor=vec4(c,1.0);}`;
  const lineVS=`attribute vec3 aPosition;attribute vec4 aColor;uniform mat4 uProjection,uView,uModel;varying vec4 vColor;void main(){vColor=aColor;gl_Position=uProjection*uView*uModel*vec4(aPosition,1.0);}`;
  const lineFS=`precision mediump float;varying vec4 vColor;void main(){gl_FragColor=vColor;}`;
  const pointVS=`attribute vec3 aPosition,aColor;attribute float aPhase,aSize;uniform mat4 uProjection,uView;uniform float uTime,uPixelRatio;varying vec3 vColor;varying float vAlpha;void main(){vec3 p=aPosition;if(aPhase>0.0)p.y+=sin(uTime*.32+aPhase)*.3;vec4 v=uView*vec4(p,1.0);gl_Position=uProjection*v;gl_PointSize=clamp(aSize*190.0/max(1.0,-v.z)*uPixelRatio,1.0,4.0*uPixelRatio);vColor=aColor;vAlpha=.55+sin(uTime*.4+abs(aPhase))*.18;}`;
  const pointFS=`precision mediump float;varying vec3 vColor;varying float vAlpha;void main(){float d=length(gl_PointCoord-.5)*2.0;gl_FragColor=vec4(vColor,(1.0-smoothstep(.15,1.0,d))*vAlpha);}`;
  const screenVS=`attribute vec2 aPosition;varying vec2 vUV;void main(){vUV=aPosition*.5+.5;gl_Position=vec4(aPosition,0.0,1.0);}`;
  const blurFS=`precision mediump float;uniform sampler2D uTexture;uniform vec2 uDirection;uniform float uThreshold;varying vec2 vUV;
    vec3 sampleAt(vec2 p){vec3 c=texture2D(uTexture,p).rgb;return c*mix(1.0,smoothstep(.53,.94,max(c.r,max(c.g,c.b))),uThreshold);}
    void main(){vec3 c=sampleAt(vUV)*.227027;c+=sampleAt(vUV+uDirection*1.384615)*.316216;c+=sampleAt(vUV-uDirection*1.384615)*.316216;c+=sampleAt(vUV+uDirection*3.230769)*.070270;c+=sampleAt(vUV-uDirection*3.230769)*.070270;gl_FragColor=vec4(c,1.0);}`;
  const compositeFS=`precision mediump float;uniform sampler2D uScene,uBloom;uniform float uDawn;varying vec2 vUV;
    void main(){vec3 c=texture2D(uScene,vUV).rgb+texture2D(uBloom,vUV).rgb*.72;float vignette=1.0-smoothstep(.24,.82,length((vUV-.5)*vec2(.8,1.0)))*.36;c*=vignette;gl_FragColor=vec4(c,1.0);}`;

  function init(canvas) {
    const gl=canvas&&canvas.getContext('webgl',{alpha:false,antialias:true,powerPreference:'high-performance',preserveDrawingBuffer:false});
    const fail=(message)=>{window.dispatchEvent(new CustomEvent('techworld-error',{detail:{message}}));};
    if(!gl){fail('当前浏览器未启用 WebGL，请开启硬件加速。');return null;}
    let alive=true,raf=0,hidden=document.hidden,contextLost=false,quality='high',district='core',timeMode='night',autoRotate=!matchMedia('(prefers-reduced-motion: reduce)').matches,showParticles=true,wireframe=false,exploring=false;
    let width=1,height=1,dpr=1,lastTime=0,elapsed=0,fps=60,frameCount=0,fpsTime=0,dragging=false,pointers=new Map(),lastPinch=0;
    let yaw=.58,pitch=.46,distance=44,targetYaw=yaw,targetPitch=pitch,targetDistance=distance,focus=5.4,targetFocus=5.4,dawn=0;
    let viewOffset=canvas.clientWidth/canvas.clientHeight>1.1?-.12:0,verticalOffset=canvas.clientWidth/canvas.clientHeight<.85?.13:0;
    let city,cityMesh,orbitMesh,shipMesh,cityLines,orbitLines,shipLines,wireMesh,sceneTarget,bloomA,bloomB;
    const I=identity(),resources=[],programs=[];
    const compile=(vs,fs)=>{const p=shaderProgram(gl,vs,fs);programs.push(p);return p;};
    let mp,lp,pp,bp,cp;
    try{mp=compile(meshVS,meshFS);lp=compile(lineVS,lineFS);pp=compile(pointVS,pointFS);bp=compile(screenVS,blurFS);cp=compile(screenVS,compositeFS);}
    catch(error){fail('WebGL 初始化失败：'+error.message);return null;}
    const attr=(p,n)=>gl.getAttribLocation(p,n),uni=(p,n)=>gl.getUniformLocation(p,n);
    const ml={p:attr(mp,'aPosition'),n:attr(mp,'aNormal'),c:attr(mp,'aColor'),e:attr(mp,'aEmission'),projection:uni(mp,'uProjection'),view:uni(mp,'uView'),model:uni(mp,'uModel'),eye:uni(mp,'uEye'),fog:uni(mp,'uFog'),dawn:uni(mp,'uDawn')};
    const ll={p:attr(lp,'aPosition'),c:attr(lp,'aColor'),projection:uni(lp,'uProjection'),view:uni(lp,'uView'),model:uni(lp,'uModel')};
    const pl={p:attr(pp,'aPosition'),c:attr(pp,'aColor'),phase:attr(pp,'aPhase'),size:attr(pp,'aSize'),projection:uni(pp,'uProjection'),view:uni(pp,'uView'),time:uni(pp,'uTime'),ratio:uni(pp,'uPixelRatio')};
    const bl={p:attr(bp,'aPosition'),tex:uni(bp,'uTexture'),dir:uni(bp,'uDirection'),threshold:uni(bp,'uThreshold')};
    const cl={p:attr(cp,'aPosition'),scene:uni(cp,'uScene'),bloom:uni(cp,'uBloom'),dawn:uni(cp,'uDawn')};
    const buffer=(data)=>{const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.STATIC_DRAW);resources.push(b);return b;};
    const mesh=(data,stride)=>({buffer:buffer(data),count:data.length/stride});
    const disposeMesh=(m)=>{if(m){gl.deleteBuffer(m.buffer);const i=resources.indexOf(m.buffer);if(i>=0)resources.splice(i,1);}};
    const quad=buffer([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]);
    const rng=seeded(73973),points=[];
    for(let i=0;i<540;i++) {
      const a=rng()*TAU,r=28+rng()*55,y=-4+rng()*48;
      points.push(Math.cos(a)*r,y,Math.sin(a)*r,.25+rng()*.3,.55+rng()*.2,.7+rng()*.3,-rng()*100,.25+rng()*.25);
    }
    for(let i=0;i<120;i++) {const a=rng()*TAU,r=2+rng()*12;points.push(Math.cos(a)*r,.5+rng()*15,Math.sin(a)*r,.2,.7+rng()*.3,.8,1+rng()*80,.12+rng()*.2);}
    const pointMesh=mesh(points,8);
    function build() {
      [cityMesh,orbitMesh,shipMesh,cityLines,orbitLines,shipLines,wireMesh].forEach(disposeMesh);
      city=makeCity(district);cityMesh=mesh(city.g.v,10);orbitMesh=mesh(city.orbit.v,10);shipMesh=mesh(city.ships.v,10);
      cityLines=mesh(city.g.l,7);orbitLines=mesh(city.orbit.l,7);shipLines=mesh(city.ships.l,7);
      const wires=[];
      // A restrained structural overlay exposes the actual triangular model.
      for(let i=0;i<city.g.v.length;i+=30){for(const pair of [[0,10],[10,20],[20,0]]){for(const j of pair)wires.push(city.g.v[i+j],city.g.v[i+j+1],city.g.v[i+j+2],.12,.65,.75,.15);}}
      wireMesh=mesh(wires,7);
    }
    build();
    function framebuffer(w,h) {
      const tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,tex);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      const fb=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tex,0);
      const depth=gl.createRenderbuffer();gl.bindRenderbuffer(gl.RENDERBUFFER,depth);gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,w,h);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth);
      return {fb,tex,depth,w,h,complete:gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE};
    }
    function disposeTarget(t){if(t){gl.deleteFramebuffer(t.fb);gl.deleteTexture(t.tex);gl.deleteRenderbuffer(t.depth);}}
    function resize() {
      if(!alive||contextLost)return;
      const rect=canvas.getBoundingClientRect();dpr=Math.min(window.devicePixelRatio||1,quality==='high'?1.8:1.2);
      const w=Math.max(1,Math.floor(rect.width*dpr)),h=Math.max(1,Math.floor(rect.height*dpr));
      if(w===width&&h===height)return;
      width=w;height=h;canvas.width=w;canvas.height=h;
      [sceneTarget,bloomA,bloomB].forEach(disposeTarget);
      sceneTarget=framebuffer(w,h);bloomA=framebuffer(Math.max(1,w>>1),Math.max(1,h>>1));bloomB=framebuffer(Math.max(1,w>>1),Math.max(1,h>>1));
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    }
    const ro=typeof ResizeObserver!=='undefined'?new ResizeObserver(resize):null;if(ro)ro.observe(canvas);window.addEventListener('resize',resize);resize();
    const enable=(location,size,stride,offset)=>{if(location<0)return;gl.enableVertexAttribArray(location);gl.vertexAttribPointer(location,size,gl.FLOAT,false,stride,offset);};
    const maxAttributes=gl.getParameter(gl.MAX_VERTEX_ATTRIBS);
    const disableAttributes=()=>{for(let i=0;i<maxAttributes;i++)gl.disableVertexAttribArray(i);};
    const drawMesh=(m,model)=>{if(!m||!m.count)return;gl.uniformMatrix4fv(ml.model,false,model||I);gl.bindBuffer(gl.ARRAY_BUFFER,m.buffer);enable(ml.p,3,40,0);enable(ml.n,3,40,12);enable(ml.c,3,40,24);enable(ml.e,1,40,36);gl.drawArrays(gl.TRIANGLES,0,m.count);};
    const drawLines=(m,model)=>{if(!m||!m.count)return;gl.uniformMatrix4fv(ll.model,false,model||I);gl.bindBuffer(gl.ARRAY_BUFFER,m.buffer);enable(ll.p,3,28,0);enable(ll.c,4,28,12);gl.drawArrays(gl.LINES,0,m.count);};
    function postprocess() {
      gl.disable(gl.DEPTH_TEST);gl.disable(gl.BLEND);gl.depthMask(false);disableAttributes();
      gl.useProgram(bp);gl.bindBuffer(gl.ARRAY_BUFFER,quad);enable(bl.p,2,8,0);gl.uniform1i(bl.tex,0);gl.activeTexture(gl.TEXTURE0);
      gl.bindFramebuffer(gl.FRAMEBUFFER,bloomA.fb);gl.viewport(0,0,bloomA.w,bloomA.h);gl.bindTexture(gl.TEXTURE_2D,sceneTarget.tex);gl.uniform2f(bl.dir,1.8/width,0);gl.uniform1f(bl.threshold,1);gl.drawArrays(gl.TRIANGLES,0,6);
      gl.bindFramebuffer(gl.FRAMEBUFFER,bloomB.fb);gl.bindTexture(gl.TEXTURE_2D,bloomA.tex);gl.uniform2f(bl.dir,0,1.8/bloomA.h);gl.uniform1f(bl.threshold,0);gl.drawArrays(gl.TRIANGLES,0,6);
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,width,height);gl.useProgram(cp);disableAttributes();gl.bindBuffer(gl.ARRAY_BUFFER,quad);enable(cl.p,2,8,0);
      gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,sceneTarget.tex);gl.uniform1i(cl.scene,0);gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,bloomB.tex);gl.uniform1i(cl.bloom,1);gl.uniform1f(cl.dawn,dawn);gl.drawArrays(gl.TRIANGLES,0,6);
      gl.activeTexture(gl.TEXTURE0);gl.depthMask(true);
    }
    function render(now) {
      if(!alive||hidden||contextLost)return;
      const dt=lastTime?Math.min((now-lastTime)/1000,.05):.016;lastTime=now;elapsed+=dt;fpsTime+=dt;frameCount++;
      if(fpsTime>.75){fps=Math.round(frameCount/fpsTime);fpsTime=0;frameCount=0;}
      if(autoRotate&&!dragging)targetYaw+=dt*.025;
      const ease=1-Math.exp(-dt*6);yaw=mix(yaw,targetYaw,ease);pitch=mix(pitch,targetPitch,ease);distance=mix(distance,targetDistance,ease);focus=mix(focus,targetFocus,ease);dawn=mix(dawn,timeMode==='dawn'?1:0,ease*.45);
      const aspect=width/height,portrait=aspect<.85;
      const cameraDistance=distance*(portrait?1.3:1);
      const eye=[Math.sin(yaw)*Math.cos(pitch)*cameraDistance,focus+Math.sin(pitch)*cameraDistance,Math.cos(yaw)*Math.cos(pitch)*cameraDistance];
      const view=lookAt(eye,[0,focus,0]);
      viewOffset=mix(viewOffset,aspect>1.1&&!exploring?-.12:0,ease*.7);
      verticalOffset=mix(verticalOffset,portrait&&!exploring?.13:0,ease*.7);
      const projection=perspective((portrait?51:43)*Math.PI/180,aspect,.15,180,viewOffset);
      projection[9]=verticalOffset;
      const fog=[mix(.013,.055,dawn),mix(.038,.068,dawn),mix(.058,.09,dawn)];
      gl.bindFramebuffer(gl.FRAMEBUFFER,sceneTarget&&sceneTarget.complete?sceneTarget.fb:null);gl.viewport(0,0,width,height);gl.clearColor(...fog,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.depthMask(true);gl.disable(gl.CULL_FACE);gl.disable(gl.BLEND);disableAttributes();
      gl.useProgram(mp);gl.uniformMatrix4fv(ml.projection,false,projection);gl.uniformMatrix4fv(ml.view,false,view);gl.uniform3fv(ml.eye,eye);gl.uniform3fv(ml.fog,fog);gl.uniform1f(ml.dawn,dawn);
      drawMesh(cityMesh,I);drawMesh(orbitMesh,rotateY(elapsed*.028));drawMesh(shipMesh,rotateY(-elapsed*.055));
      gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE);gl.depthMask(false);disableAttributes();
      gl.useProgram(lp);gl.uniformMatrix4fv(ll.projection,false,projection);gl.uniformMatrix4fv(ll.view,false,view);drawLines(cityLines,I);drawLines(orbitLines,rotateY(elapsed*.028));drawLines(shipLines,rotateY(-elapsed*.055));if(wireframe)drawLines(wireMesh,I);
      if(showParticles){disableAttributes();gl.useProgram(pp);gl.uniformMatrix4fv(pl.projection,false,projection);gl.uniformMatrix4fv(pl.view,false,view);gl.uniform1f(pl.time,elapsed);gl.uniform1f(pl.ratio,dpr);gl.bindBuffer(gl.ARRAY_BUFFER,pointMesh.buffer);enable(pl.p,3,32,0);enable(pl.c,3,32,12);enable(pl.phase,1,32,24);enable(pl.size,1,32,28);gl.drawArrays(gl.POINTS,0,pointMesh.count);}
      gl.depthMask(true);if(sceneTarget&&sceneTarget.complete&&bloomA.complete&&bloomB.complete)postprocess();
      raf=requestAnimationFrame(render);
    }
    function eventPosition(e){const r=canvas.getBoundingClientRect();return{x:e.clientX-r.left,y:e.clientY-r.top};}
    function down(e){if(e.pointerType==='touch'&&window.innerWidth<=900&&!exploring)return;if(e.button!==undefined&&e.button!==0)return;pointers.set(e.pointerId,eventPosition(e));dragging=true;canvas.classList.add('is-dragging');try{canvas.setPointerCapture(e.pointerId);}catch(_){}if(pointers.size===2){const ps=[...pointers.values()];lastPinch=Math.hypot(ps[0].x-ps[1].x,ps[0].y-ps[1].y);}}
    function move(e){if(!pointers.has(e.pointerId))return;const old=pointers.get(e.pointerId),p=eventPosition(e);pointers.set(e.pointerId,p);if(pointers.size===1){targetYaw-=(p.x-old.x)*.006;targetPitch=clamp(targetPitch+(p.y-old.y)*.004,.18,1.15);}else{const ps=[...pointers.values()],pinch=Math.hypot(ps[0].x-ps[1].x,ps[0].y-ps[1].y);if(lastPinch>0)targetDistance=clamp(targetDistance*lastPinch/pinch,22,58);lastPinch=pinch;}e.preventDefault();}
    function up(e){pointers.delete(e.pointerId);dragging=pointers.size>0;lastPinch=0;if(!dragging)canvas.classList.remove('is-dragging');}
    function wheel(e){if(window.innerWidth<=900&&!exploring)return;e.preventDefault();targetDistance=clamp(targetDistance*Math.exp(e.deltaY*.0008),22,58);}
    function visibility(){hidden=document.hidden;if(hidden){cancelAnimationFrame(raf);lastTime=0;}else if(alive&&!contextLost){lastTime=0;raf=requestAnimationFrame(render);}}
    function lost(e){e.preventDefault();contextLost=true;cancelAnimationFrame(raf);fail('图形上下文已暂停。重新载入页面可恢复场景。');}
    canvas.style.touchAction='none';canvas.addEventListener('pointerdown',down);canvas.addEventListener('pointermove',move);canvas.addEventListener('pointerup',up);canvas.addEventListener('pointercancel',up);canvas.addEventListener('wheel',wheel,{passive:false});canvas.addEventListener('webglcontextlost',lost);document.addEventListener('visibilitychange',visibility);
    function stats(){return{supported:true,fps,triangles:Math.round((cityMesh.count+orbitMesh.count+shipMesh.count)/3),buildings:city.buildings,vertices:cityMesh.count+orbitMesh.count+shipMesh.count,particles:showParticles?pointMesh.count:0,district,quality,time:timeMode,autoRotate,wireframe,zoom:Math.round(100*44/targetDistance),renderer:'WebGL',drawCalls:showParticles?10:9};}
    const api={
      setDistrict(id){if(!['core','energy','orbital'].includes(id)||id===district)return;district=id;build();targetFocus=id==='energy'?4.4:5.4;targetDistance=id==='orbital'?46:44;},
      setTime(mode){if(mode==='night'||mode==='dawn')timeMode=mode;},
      setAutoRotate(value){autoRotate=!!value;},setWireframe(value){wireframe=!!value;},setParticles(value){showParticles=!!value;},
      setExplore(value){exploring=!!value;if(!exploring){for(const id of pointers.keys()){try{canvas.releasePointerCapture(id);}catch(_){}}pointers.clear();dragging=false;lastPinch=0;canvas.classList.remove('is-dragging');}},
      orbitBy(yawDelta,pitchDelta){if(Number.isFinite(yawDelta))targetYaw+=yawDelta;if(Number.isFinite(pitchDelta))targetPitch=clamp(targetPitch+pitchDelta,.18,1.15);},
      zoomBy(factor){if(Number.isFinite(factor)&&factor>0)targetDistance=clamp(targetDistance*factor,22,58);},
      setQuality(value){quality=value==='balanced'?'balanced':'high';resize();},
      resetView(){targetYaw=.58;targetPitch=.46;targetDistance=district==='orbital'?46:44;targetFocus=district==='energy'?4.4:5.4;},getStats:stats,
      destroy(){if(!alive)return;alive=false;cancelAnimationFrame(raf);if(ro)ro.disconnect();window.removeEventListener('resize',resize);document.removeEventListener('visibilitychange',visibility);canvas.removeEventListener('pointerdown',down);canvas.removeEventListener('pointermove',move);canvas.removeEventListener('pointerup',up);canvas.removeEventListener('pointercancel',up);canvas.removeEventListener('wheel',wheel);canvas.removeEventListener('webglcontextlost',lost);resources.forEach(b=>gl.deleteBuffer(b));programs.forEach(p=>gl.deleteProgram(p));[sceneTarget,bloomA,bloomB].forEach(disposeTarget);}
    };
    if(!hidden)raf=requestAnimationFrame(render);
    queueMicrotask(()=>window.dispatchEvent(new CustomEvent('techworld-ready',{detail:stats()})));
    return api;
  }
  window.TechWorld={init};
})();
