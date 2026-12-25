"""Exercise launcher state, file naming and child command construction with mock APIs.
Run with Python on Linux x86_64 using GCC. Does not run the Windows executable.
"""
from pathlib import Path
import re, tempfile, subprocess
P=Path(__file__).resolve().parent
stubs=r'''
#include "launcher.c"
static int calls,failed,downloads,files,first,portChosen;
static W cmdline[5][1400],pathSaved[600];
static int eq(Str a,Str b){while(*a&&*a==*b){a++;b++;}return *a==*b;}
static int contains(Str hay,Str test){for(;*hay;hay++){int j=0;while(test[j]&&hay[j]==test[j])j++;if(!test[j])return 1;}return 0;}
W* lstrcpyW(W*a,Str b){W*c=a;while((*c++=*b++));return a;}
int lstrlenW(Str a){int i=0;while(a[i])i++;return i;}
W* lstrcatW(W*a,Str b){lstrcpyW(a+lstrlenW(a),b);return a;}
#include "test_location.h"
U GetFileAttributesW(Str a){if(eq(a,TEST_DIR))return 16;if(first && eq(a,PY))return -1;return 128;}
H CreateFileW(Str p,U a,U b,Sec*c,U d,U e,H f){
 if(eq(p,TEST_DIR L"\\VoiceTrace.install")&&haveInstall)return (H)6;
 if(eq(p,PORT))return (H)5;
 if(eq(p,L"VoiceTrace.install.new"))return (H)7;
 if(a==0x40000000&&!eq(p,MARKER)&&!eq(p,L"payload.tmp"))unexpectedWrites++;
 return (H)2;
}
int ReadFile(H file,void*b,U cap,U*n,H x){
 if(file==(H)6){
  const B*src=haveInstall==21?(const B*)"VoiceTrace/2.1\r\n":haveInstall==22?(const B*)"VoiceTrace/2.2\r\n":haveInstall==23?(const B*)"VoiceTrace/2.3\r\n":haveInstall==24?(const B*)"VoiceTrace/2.4\r\n":haveInstall==25?(const B*)"VoiceTrace/2.5\r\n":(const B*)"VoiceTrace/2.6\r\n";
  *n=sizeof(signature)-1;
  for(U i=0;i<*n;i++)((B*)b)[i]=src[i];
  if(haveInstall==99)((B*)b)[0]='!';
 }else if(file==(H)5){B*d=b;d[0]='8';d[1]='7';d[2]='6';d[3]='7';*n=4;}
 else *n=0;
 return 1;
}
int WriteFile(H file,const void*b,U cap,U*n,H x){
 writes++;if(denyWrite)return 0;
 if(file==(H)7){
  if(cap!=sizeof(signature)-1)return 0;
  for(U i=0;i<cap;i++)if(((B*)b)[i]!=signature[i])return 0;
  correctMarker=1;
 }
 *n=cap;return 1;
}
int MoveFileExW(Str a,Str b,U flags){
 if(eq(a,L"VoiceTrace.new")){
  if(lockExe||!eq(b,TEST_DIR L"\\VoiceTrace.exe"))return 0;
 }else if(eq(a,L"VoiceTrace.install.new")){
  if(denyMarker||!correctMarker||!eq(b,MARKER))return 0;
  haveInstall=CURRENT;
 }else if(!eq(a,L"payload.tmp")||(!eq(b,L"index.html")&&!eq(b,L"backend\\server.py")&&!eq(b,L"backend\\models.py")&&!eq(b,L"windows\\setup.py")))unexpectedWrites++;
 files++;return 1;
}
int DeleteFileW(Str p){
 if(!eq(p,PORT)&&!eq(p,L"phase.txt"))unexpectedWrites++;
 return 1;
}
H WinHttpOpen(Str ua,U a,Str b,Str c,U d){downloads++;return 0;}
int CreateProcessW(Str exe,W*args,H a,H b,int inherit,U flags,H env,Str cwd,StartInfo*si,PInfo*pi){
 if(!contains(exe,L"中文 路径")||args[0]!='"'||!inherit||!eq(cwd,home)||si->size!=104||!si->output)return 0;
 CP(cmdline[calls++],args);pi->thread=(H)2;pi->process=(H)3;return 1;
}
int GetExitCodeProcess(H p,U*n){*n=(failed&&calls==1);return 1;}
U WaitForSingleObject(H p,U tm){static int count=0;return (count++%2)?0:258;}
int PostMessageW(H h,U m,Z a,I b){if(m==READY)portChosen=a;return 1;}
I ShellExecuteW(H h,Str op,Str p,Str arg,Str cwd,int w){CP(pathSaved,p);return 44;}
int __attribute__((sysv_abi)) main(void){
 int t=locationTests();if(t)return t;
 proc(0,0x111,101,0);
 if(!contains(pathSaved,L"index.html")||downloads||calls)return 2;
 logHandle=(H)1;
 for(int i=0;i<4;i++){
  calls=0;first=i==3;portChosen=0;mode=i;
  if(enhanced()!=0||calls!=2+first||portChosen!=8767||downloads)return 3;
  if(!contains(cmdline[first],L"setup.py ")||cmdline[first][lstrlenW(cmdline[first])-1]!=('0'+i))return 4;
  if(contains(cmdline[first+1],L"--demucs")!=!!(i&2)||contains(cmdline[first+1],L"--whisper small")!=!!(i&1))return 5;
  if(first&&(!contains(cmdline[0],L"--managed-python --python 3.12")||contains(cmdline[0],L"--clear")))return 6;
 }
 proc(0,READY,8767,0);
 if(!eq(url,L"http://127.0.0.1:8767/"))return 7;
 proc(0,0x111,104,0);if(!eq(url,pathSaved))return 8;
 calls=0;failed=1;first=0;
 if(!enhanced()||calls!=1)return 9;
 stopping=1;calls=0;enhanced();if(calls)return 10;
 if(unexpectedWrites)return 40;
 return 0;
}
'''
def run():
 injected=set(re.findall(r'^\w+\*? (\w+)\(',stubs+(P/"test_location.h").read_text(),re.M))
 defs=[]
 for ret,name,args in re.findall(r'^API\(\w+,([^,]+),(\w+),\((.*?)\)\)',(P/'winapi.h').read_text(),re.M):
  if name not in injected:
   params=', '.join(t+' arg'+str(i) if t!='void' else t for i,t in enumerate(args.split(',')))
   value='__builtin_trap();' if name=='ExitProcess' else '' if ret=='void' else 'return ('+ret+')1;'
   defs.append(f'{ret} {name}({params})'+'{'+value+'}')
 for label in ('page','setup','server','models'):
  defs.append('const B '+label+'[]={1},'+label+'_end[]={2};')
 with tempfile.TemporaryDirectory() as t:
  f=Path(t)/'mock.c';f.write_text(stubs+'\n'+'\n'.join(defs))
  subprocess.run(['gcc','-I',str(P),'-mabi=ms','-mno-red-zone','-fshort-wchar','-ffreestanding','-Os',str(f),'-o',str(f.with_suffix(''))],check=True)
  subprocess.run([str(f.with_suffix(''))],check=True)
 print('PASS launcher source with mocked Win32, folder choice and cancellation, no writes before confirmation, write denial, private paths, relaunch, 2.1/2.2/2.3/2.4 upgrade to 2.5 and interrupted upgrade recovery, locked executable, foreign marker rejection, 4 component combinations, local startup, no download on basic, Unicode path, alternate port, error and cancellation.')
if __name__=='__main__':run()
