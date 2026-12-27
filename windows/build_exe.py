"""Build a native Windows x64 GUI using x86-64 GNU binutils and GCC on Linux."""
import os, sys, subprocess, re, struct, tempfile
from pathlib import Path
from collections import defaultdict
P=Path(__file__).resolve().parent
root=P.parent
ASSETS={'page':'index.html','server':'backend/server.py','models':'backend/models.py','setup':'windows/setup.py'}
output=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else root/'VoiceTrace_2.5.exe'
def pack(fmt,*args):return struct.pack('<'+fmt,*args)
def pad(b):return b+b'\0'*(-len(b)%4)
def u(s):return (s+'\0').encode('utf-16le')
def block(key,data=b'',subs=(),kind=1):
 b=pad(pack('HHH',0,len(data)//(2 if kind else 1),kind)+u(key))+data
 for sub in subs:b=pad(b)+sub
 return pack('H',len(b))+b[2:]
def version():
 fields={'CompanyName':'VoiceTrace','ProductName':'声迹 VoiceTrace','FileDescription':'声迹 · 本机声乐分析与练习','FileVersion':'2.5.0.0','OriginalFilename':'VoiceTrace_2.5.exe','ProductVersion':'2.5.0.0'}
 fixed=pack('13I',0xfeef04bd,0x10000,0x20005,0,0x20005,0,0x3f,0,0x40004,1,0,0,0)
 return block('VS_VERSION_INFO',fixed,[block('StringFileInfo',subs=[block('080404B0',subs=[block(k,u(v)) for k,v in fields.items()])]),block('VarFileInfo',subs=[block('Translation',pack('HH',2052,1200),kind=0)])],0)
def icon(n):
 # Rasterize a rounded blue tile and five waveform strokes as an icon DIB.
 data=bytearray();mask=bytearray()
 for j in range(n):
  row=0
  for i in range(n):
   x,y=((i+.5)*40/n,(j+.5)*40/n)
   outer=max(abs(x-20)-10,0)**2+max(abs(y-20)-10,0)**2>100
   bar=any((x-8-6*k)**2+max(0,abs(y-20)-r)**2<=1.8**2 for k,r in enumerate([4,9,13,7,3]))
   data+=bytes([0,0,0,0] if outer else [255,255,255,255] if bar else [235,80+int(y),51,255])
   row=(row<<1)|int(outer)
  mask+=(row<<(-n%32)).to_bytes((n+31)//32*4,'big')
 return pack('IiiHHIIiiII',40,n,2*n,1,32,0,len(data),0,0,0,0)+data+mask
manifest=b'''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<assembly xmlns="urn:schemas-microsoft-com:asm.v1" manifestVersion="1.0">
<assemblyIdentity version="2.5.0.0" name="VoiceTrace.Studio" type="win32" processorArchitecture="amd64"/>
<trustInfo xmlns="urn:schemas-microsoft-com:asm.v3"><security><requestedPrivileges><requestedExecutionLevel level="asInvoker" uiAccess="false"/></requestedPrivileges></security></trustInfo>
<dependency><dependentAssembly><assemblyIdentity type="win32" name="Microsoft.Windows.Common-Controls" version="6.0.0.0" processorArchitecture="amd64" publicKeyToken="6595b64144ccf1df" language="*"/></dependentAssembly></dependency>
<compatibility xmlns="urn:schemas-microsoft-com:compatibility.v1"><application><supportedOS Id="{8e0f7a12-bfb3-4fe8-b9a5-48fd50a15a9a}"/></application></compatibility>
<application xmlns="urn:schemas-microsoft-com:asm.v3"><windowsSettings><dpiAware xmlns="http://schemas.microsoft.com/SMI/2005/WindowsSettings">true</dpiAware></windowsSettings></application>
</assembly>'''
def resources(rva):
 sizes=[16,24,32,48,64,128]
 icons={i+1:icon(n) for i,n in enumerate(sizes)}
 group=pack('HHH',0,1,len(icons))+b''.join(pack('4BHHIH',n,n,0,0,1,32,len(icons[i]),i) for i,n in enumerate(sizes,1))
 types={3:icons,14:{1:group},16:{1:version()},24:{1:manifest}}
 b=bytearray()
 def build(tree):
  pos=len(b)
  b.extend(pack('IIHHHH',0,0,0,0,0,len(tree))+bytes(8*len(tree)))
  for i,(k,value) in enumerate(sorted(tree.items())):
   if isinstance(value,dict):addr=build(value)|0x80000000
   else:
    addr=len(b);b.extend(pack('IIII',addr+rva+16,len(value),0,0)+pad(value))
   struct.pack_into('<II',b,pos+16+8*i,k,addr)
  return pos
 build({k:{i:{2052:v} for i,v in group.items()} for k,group in types.items()})
 return b
def run(*args,stdin=None):
 subprocess.run(args,input=stdin,text=True,check=True)
def asm(name,text):run('as','--64','-o',name+'.o',stdin=text+'\n')
def build():
 libs=defaultdict(list)
 for lib,fn in re.findall(r'^API\((\w+),[^,]*,(\w+),', (P/'winapi.h').read_text(),re.M):libs[lib].append(fn)
 for lib,syms in libs.items():
  # Build import archives from DLL names and prototypes. No stub code is shipped.
  Path('exports.def').write_text('LIBRARY '+lib.upper()+'.dll\nEXPORTS\n'+'\n'.join(syms)+'\n')
  asm('names','\n'.join('.globl '+fn+'\n'+fn+': ret' for fn in syms))
  run('ld','-m','i386pep','--dll','--entry=0','--out-implib='+lib+'.a','-o','temp.dll','exports.def','names.o')
 run('gcc','-Wall','-Werror','-Wframe-larger-than=2800','-Os','-fno-ident','-mabi=ms','-ffreestanding','-fno-stack-protector','-mno-red-zone','-fshort-wchar','-fno-asynchronous-unwind-tables','-fno-jump-tables','-fno-merge-constants','-fpie','-c',P/'launcher.c','-o','launcher.o')
 parts=['.section .rdata,"a"']
 for k,f in ASSETS.items():
  Path(k+'.bin').write_bytes((root/f).read_bytes())
  parts.append(f'.globl {k},{k}_end\n{k}:\n.incbin "{k}.bin"\n{k}_end:')
 asm('payload','\n'.join(parts))
 for i in range(2):
  Path('resources.bin').write_bytes(resources(0 if not i else rva))
  asm('resources','.section .rsrc,"a"\n.incbin "resources.bin"')
  run('ld','-m','i386pep','-s','--no-insert-timestamp','--dynamicbase','--nxcompat','--high-entropy-va','--subsystem','windows:6.00','--entry','start','-o','VoiceTrace.exe','launcher.o','payload.o','resources.o',*[lib+'.a' for lib in libs])
  raw=Path('VoiceTrace.exe').read_bytes()
  off=struct.unpack_from('<I',raw,60)[0]+24
  loc=struct.unpack_from('<I',raw,off+112+2*8)[0]
  if i:assert loc and rva==loc
  rva=loc
 output.write_bytes(raw)
 print('PE built',output.name,len(raw))
if __name__=='__main__':
 prev=Path.cwd()
 with tempfile.TemporaryDirectory() as temp:
  os.chdir(temp)
  try:build()
  finally:os.chdir(prev)

