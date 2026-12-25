/* Mocked directory picker, file system and process environment, only for test_launcher.py. */
static int writes,dirs,copies,pickCancel,notEmpty,denyWrite,haveInstall,runFromTarget,envFlags;
static int denyMarker,correctMarker,lockExe,unexpectedWrites;
#define TEST_DIR L"D:\\中文 路径\\VoiceTrace"
static W longPath[300],current[600];
static const W selected[]=L"D:\\中文 路径";
U GetModuleFileNameW(H h,W *dst,U n){
 CP(dst,runFromTarget?TEST_DIR L"\\VoiceTrace.exe":L"C:\\Downloads\\VoiceTrace_2.5.exe");
 return lstrlenW(dst);
}
int lstrcmpiW(Str a,Str b){return !eq(a,b);}
int CreateDirectoryW(Str p,H h){dirs++;return 1;}
int SetCurrentDirectoryW(Str path){CP(current,path);return 1;}
int PathIsDirectoryEmptyW(Str p){return !notEmpty;}
int CopyFileW(Str a,Str b,int f){copies++;return eq(a,moduleName)&&eq(b,L"VoiceTrace.new");}
int SetEnvironmentVariableW(Str key,Str path){
 if(!path)return 1;
 if(contains(path,L":\\")&&!contains(path,TEST_DIR))return 0;
 if(eq(key,L"UV_PYTHON_INSTALL_DIR")&&eq(path,TEST_DIR L"\\managed-python"))envFlags|=1;
 if(eq(key,L"UV_CACHE_DIR")&&eq(path,TEST_DIR L"\\cache\\uv"))envFlags|=2;
 if(eq(key,L"TMP")&&eq(path,TEST_DIR L"\\tmp"))envFlags|=4;
 if(eq(key,L"TEMP")&&eq(path,TEST_DIR L"\\tmp"))envFlags|=8;
 if(eq(key,L"HF_HOME")&&eq(path,TEST_DIR L"\\models\\huggingface"))envFlags|=16;
 if(eq(key,L"TORCH_HOME")&&eq(path,TEST_DIR L"\\models\\torch"))envFlags|=32;
 if(eq(key,L"PIP_CACHE_DIR")&&eq(path,TEST_DIR L"\\cache\\pip"))envFlags|=64;
 return 1;
}
static W confirmCaption[80],freeCaption[280];
H CreateWindowExW(U flags,Str cls,Str title,U style,int x,int y,int w,int h,H owner,H id,H inst,H args){
 static Z seq=0;
 return (H)(++seq);
}
int SetWindowTextW(H handle,Str title){
 if(handle==confirmBtn)CP(confirmCaption,title);
 if(handle==freeView)CP(freeCaption,title);
 return 1;
}
static int flagsOk;
static U releaseMock(H h){return 0;}
static int optionsMock(H h,U *f){*f=0;return 0;}
static int setFlagsMock(H h,U f){flagsOk=(f&0x60)==0x60;return 0;}
static int titleMock(H h,Str p){return 0;}
static int showMock(H h,H p){return pickCancel?(int)0x800704c7:0;}
static int displayMock(H h,U code,W**p){*p=(W*)selected;return code==0x80058000u?0:-1;}
static H vt[21],it[6];static ComInterface mockPicker={vt},mockItem={it};
static int resultMock(H h,H *item){*item=&mockItem;return 0;}
int CoCreateInstance(const void*a,H parent,U type,const void*b,H*obj){
 vt[2]=it[2]=releaseMock;it[5]=displayMock;vt[3]=showMock;vt[9]=setFlagsMock;vt[10]=optionsMock;
 vt[17]=vt[18]=titleMock;vt[20]=resultMock;*obj=&mockPicker;return 0;
}
int SHGetPathFromIDListW(H p,W*path){CP(path,selected);return 1;}
static int locationTests(void){
 comReady=1;
 if(fromInstalled(chosen)||!moduleName[0])return 11;
 setupControls();makingMain=1;controls();showPage(1);
 if(counts[0]>=36||counts[1]>=36)return 12;
 proc(0,0x111,202,0);proc(0,0x111,104,0);
 pickCancel=1;proc(0,0x111,201,0);
 if(!inSetup||chosen[0]||writes||dirs||copies||downloads||calls||!flagsOk)return 13;
 if(candidate(L"D:\\",chosen)||!eq(chosen,L"D:\\VoiceTrace"))return 14;
 if(candidate(TEST_DIR L"\\",chosen)||!eq(chosen,TEST_DIR))return 15;
 CP(longPath,L"D:\\");for(int i=3;i<190;i++)longPath[i]='t';
 if(!candidate(longPath,chosen)||!candidate(L"\\\\server\\share",chosen))return 16;
 pickCancel=0;proc(0,0x111,201,0);proc(0,0x111,203,0);
 if(!eq(chosen,TEST_DIR)||writes||dirs||copies||downloads||calls)return 17;
 notEmpty=1;proc(0,0x111,202,0);
 if(!inSetup||installed||writes||copies||downloads)return 18;
 notEmpty=0;denyWrite=1;proc(0,0x111,202,0);
 if(!inSetup||installed||copies||downloads||home[0])return 19;
 denyWrite=0;proc(0,0x111,202,0);
 if(!eq(home,TEST_DIR)||!eq(current,home)||inSetup||!installed||files!=5||copies!=1||downloads||calls||envFlags!=127)return 20;
 proc(0,0x111,108,0);if(!inSetup||chosen[0])return 21;
 proc(0,0x111,203,0);if(inSetup||!eq(home,TEST_DIR)||copies!=1)return 22;
 int total=writes;runFromTarget=1;haveInstall=CURRENT;notEmpty=1;
 if(!fromInstalled(chosen)||!eq(chosen,TEST_DIR)||installAt(chosen)||copies!=1||files!=9||writes-total!=4)return 23;
 comReady=0;if(shellSelect(pickerPath)!=1||!eq(pickerPath,selected))return 24;
 /* A malformed or newer marker does not grant permission to overwrite files. */
 int count=files;total=writes;runFromTarget=0;haveInstall=26;
 if(fromInstalled(chosen)||marked(TEST_DIR)||!installAt(TEST_DIR)||files!=count||writes!=total)return 25;
 haveInstall=99;
 if(marked(TEST_DIR)||!installAt(TEST_DIR)||files!=count||writes!=total)return 33;
 for(int oldVersion=21;oldVersion<=24;oldVersion++){
  count=files;total=writes;runFromTarget=0;correctMarker=0;envFlags=0;
  if(fromInstalled(chosen))return 34;
  haveInstall=oldVersion;
  if(marked(TEST_DIR)!=oldVersion||candidate(selected,chosen)||!eq(chosen,TEST_DIR))return 26;
  showPage(1);proc(0,0x111,201,0);
  if(!eq(chosen,TEST_DIR)||files!=count||writes!=total)return 27;
  if(!eq(confirmCaption,L"升级到 2.5")||!contains(freeCaption,L"保留增强环境、模型和缓存"))return 36;
  if(!contains(freeCaption,oldVersion==21?L"2.1":oldVersion==22?L"2.2":oldVersion==23?L"2.3":L"2.4"))return 37;
  lockExe=1;proc(0,0x111,202,0);
  if(!inSetup||marked(TEST_DIR)!=oldVersion||files!=count||writes!=total)return 28;
  lockExe=0;proc(0,0x111,202,0);
  if(inSetup||marked(TEST_DIR)!=CURRENT||files!=count+6||writes!=total+5||!correctMarker||downloads||calls||unexpectedWrites)return 29;
  /* If the marker was locked, launching the new installed EXE retries with no self-copy. */
  count=files;haveInstall=oldVersion;denyMarker=1;correctMarker=0;
  if(!installAt(TEST_DIR)||files!=count+1||haveInstall!=oldVersion)return 30;
  denyMarker=0;runFromTarget=1;int oldCopies=copies;
  if(!fromInstalled(chosen)||installAt(chosen)||marked(TEST_DIR)!=CURRENT||copies!=oldCopies||files!=count+6)return 31;
  if(unexpectedWrites||downloads||calls)return 32;
  if(envFlags!=127)return 35;
 }
 return 0;
}
