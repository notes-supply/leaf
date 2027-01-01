export function variants({shaders:{close:[vs,fs]},inputs}) {
  const shaders={}
  function add(name,src){shaders[name]=[vs,src]}
  const split=(s,a,b)=>{if(!s.includes(a)||!s.includes(b)) throw Error(a+' '+b);return s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)))}
  const lit=split(fs,"void main","vec3 c=countryAt")
  const body=split(fs,"float fx=float(x)","}void main")
  const top=fs.slice(0,fs.indexOf("vec3 countryAt"))
  const main=content=>top+lit+"int x=a.x,y=a.y;float lightHere=lightAt(mid);"+content.replace(/return\s*([^;]+);/g,'{colour=vec4(($1)*lightHere,1.);return;}')+"}"
  const country=content=>fs.replace(body,content)
  const kinds=split(body,"if(k==1u){uint wood","float cover=k==11u")
  const before=body.slice(0,body.indexOf(kinds))
  const field=body.slice(body.indexOf("if(k==11u){bool north"))
  const grass=split(body,"float cover=k==11u","if(k==11u){bool north")
  const after=grass+field
  const toSwitch=content=>{
    const rock=split(kinds,"if(k==3u)","if(k==6u)")
    const cases=kinds.replace(rock,"").replace("if(k==2u||k==13u)","case 2u:case 13u:").replace(/if\(k==(\d+u)\)\{/g,'case $1:{')
    return content.replace(kinds,rock+"switch(k){"+cases+"default:break;}")
  }
  const sprig=split(fs,"int i=x/15","vec3 grassAt")
  const flat=s=>s.replace(sprig,`int i=x/15,j=y/11;uint h=hashU(i,j,31);
    int dx=x-(i*15+3+int((h>>4u)%9u));int dy=y-(j*11+5+int((h>>9u)%5u));
    if((h&16384u)!=0u)dx=-dx;
    int width=1+int((h>>20u)&1u);int tip=(h&32768u)==0u?-1:-2-int((h>>18u)&1u);
    vec3 outc=base;
    if(dy==tip-1&&dx>=-1&&dx<=0)outc=(h>>28u)==0u?(((h>>16u)&1u)==1u?C[22]:C[33]):(dx==-1?mix(base,C[4],.56):base);
    if((dx==0&&dy<0&&dy>=tip)||(dy==-1&&abs(dx)==2)||(dy==-2&&dx==3&&tip<-1))outc=mix(base,C[3],dx==0?.7:.52);
    if(dx==-2&&width==1)outc=base;
    if(dy==0&&abs(dx)<=width)outc=mix(base,C[0],.6);
    if(dy==1&&abs(dx-1)<=width)outc=mix(base,C[29],.27);
    return float(h&15u)>1.+bank*9.?base:outc;}`)
  add('base',fs)
  add('pragma',fs.replace('\n','\n#pragma optimize(off)\n'))
  add('main',main(body))
  add('switch',country(toSwitch(body)))
  add('switchMain',main(toSwitch(body)))
  add('flat',flat(fs))
  add('flatSwitch',flat(country(toSwitch(body))))
  add('flatMain',flat(main(toSwitch(body))))
  add('front',country(before+'return vec3(f,g2,float(k));'))
  const fromTex="float fx=float(x),fy=float(y);vec2 j=vec2(fx,fy);float jy=fy;uint b=at(ivec2(x,y)>>4);uint k=b&15u,d=b>>4;float f=hash(x,y,34),g2=hash(x>>1,y>>1,44);"
  add('kinds',country(fromTex+kinds+'return C[3];'))
  add('fields',country(fromTex+'float cover=coverAt(j);vec3 grass=vec3(g2);'+field))
  add('grass',country(fromTex+'return grassAt(x,y,d);'))
  return {shaders,inputs}
}
