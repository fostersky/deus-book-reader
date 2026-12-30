; The installer for Windows; dev/desk.mjs calls it. It installs for one person only, so it never has to ask for an administrator.
Unicode true
!include "MUI2.nsh"
!include "LogicLib.nsh"
!include "x64.nsh"
!include "WinVer.nsh"
!include "FileFunc.nsh"

!define NAME "Deus Book Reader"
!define EXE "${NAME}.exe"
!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\${NAME}"
!define CLASSES "Software\Classes"

Name "${NAME}"
OutFile "${OUT}"
InstallDir "$LOCALAPPDATA\Programs\${NAME}"
RequestExecutionLevel user
SetCompressor /SOLID lzma
SetCompressorDictSize 64
ManifestDPIAware true
BrandingText " "
ShowInstDetails nevershow
ShowUninstDetails nevershow

VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "${NAME}"
VIAddVersionKey "FileDescription" "${NAME} Setup"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "CompanyName" "Foster Krajewski"
VIAddVersionKey "LegalCopyright" "Copyright © 2026 Foster Krajewski"

!define MUI_ICON "${ICON}"
!define MUI_UNICON "${ICON}"
!define MUI_WELCOMEFINISHPAGE_BITMAP "${SIDE}"
!define MUI_WELCOMEPAGE_TITLE "Install ${NAME}"
!define MUI_WELCOMEPAGE_TEXT "It puts Deus in your Start menu and on your desktop. Press Install to go on."
!define MUI_FINISHPAGE_TITLE "Deus is installed"
!define MUI_FINISHPAGE_TEXT "You find it in the Start menu and on your desktop. To add a book, press Add in Deus, or drop the file onto its window."
!define MUI_FINISHPAGE_RUN "$INSTDIR\${EXE}"
!define MUI_FINISHPAGE_RUN_TEXT "Open Deus now"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

; a program that is running can't be replaced
!macro CLOSED
  ${If} ${FileExists} "$INSTDIR\${EXE}"
    ${Do}
      ClearErrors
      FileOpen $0 "$INSTDIR\${EXE}" a
      ${If} ${Errors}
        MessageBox MB_RETRYCANCEL|MB_ICONINFORMATION "${NAME} is still open. Close it, then press Retry." /SD IDCANCEL IDRETRY +2
        Abort
      ${Else}
        FileClose $0
        ${Break}
      ${EndIf}
    ${Loop}
  ${EndIf}
!macroend

Function .onInit
  ${IfNot} ${AtLeastWin10}
    MessageBox MB_OK|MB_ICONINFORMATION "${NAME} needs Windows 10 or later." /SD IDOK
    Abort
  ${EndIf}
  ${IfNot} ${RunningX64}
    MessageBox MB_OK|MB_ICONINFORMATION "${NAME} needs a 64-bit Windows." /SD IDOK
    Abort
  ${EndIf}
FunctionEnd

!macro OPENS ext what
  WriteRegStr HKCU "${CLASSES}\DeusBookReader.${ext}" "" "${what}"
  WriteRegStr HKCU "${CLASSES}\DeusBookReader.${ext}\DefaultIcon" "" "$INSTDIR\${EXE},0"
  WriteRegStr HKCU "${CLASSES}\DeusBookReader.${ext}\shell\open\command" "" '"$INSTDIR\${EXE}" "%1"'
  WriteRegStr HKCU "${CLASSES}\.${ext}\OpenWithProgids" "DeusBookReader.${ext}" ""
  WriteRegStr HKCU "${CLASSES}\Applications\${EXE}\SupportedTypes" ".${ext}" ""
!macroend

Section
  !insertmacro CLOSED
  ${If} ${FileExists} "$INSTDIR\${EXE}"
    RMDir /r "$INSTDIR\resources" ; what an older version had and this one hasn't
  ${EndIf}
  SetOutPath "$INSTDIR"
  File /r "${FROM}\*.*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortCut "$SMPROGRAMS\${NAME}.lnk" "$INSTDIR\${EXE}"
  CreateShortCut "$DESKTOP\${NAME}.lnk" "$INSTDIR\${EXE}"

  ; it is offered for books, and only takes over EPUB files when nothing else on the computer opens them
  WriteRegStr HKCU "${CLASSES}\Applications\${EXE}" "FriendlyAppName" "${NAME}"
  WriteRegStr HKCU "${CLASSES}\Applications\${EXE}\shell\open\command" "" '"$INSTDIR\${EXE}" "%1"'
  !insertmacro OPENS "epub" "EPUB book"
  !insertmacro OPENS "pdf" "PDF document"
  ReadRegStr $0 HKCR ".epub" ""
  ${If} $0 == ""
    WriteRegStr HKCU "${CLASSES}\.epub" "" "DeusBookReader.epub"
  ${EndIf}
  System::Call 'shell32::SHChangeNotify(i 0x8000000, i 0, i 0, i 0)'

  WriteRegStr HKCU "${KEY}" "DisplayName" "${NAME}"
  WriteRegStr HKCU "${KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${KEY}" "Publisher" "Foster Krajewski"
  WriteRegStr HKCU "${KEY}" "DisplayIcon" "$INSTDIR\${EXE}"
  WriteRegStr HKCU "${KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${KEY}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegDWORD HKCU "${KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${KEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  WriteRegDWORD HKCU "${KEY}" "EstimatedSize" $0
SectionEnd

!macro FORGETS ext
  DeleteRegKey HKCU "${CLASSES}\DeusBookReader.${ext}"
  DeleteRegValue HKCU "${CLASSES}\.${ext}\OpenWithProgids" "DeusBookReader.${ext}"
!macroend

Section "Uninstall"
  !insertmacro CLOSED
  ${IfNot} ${FileExists} "$INSTDIR\${EXE}"
    Abort
  ${EndIf}
  MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "Delete the books in Deus as well, with your notes and your places in them?$\n$\nChoose No to find them again if you install Deus another time." /SD IDNO IDNO +2
  RMDir /r "$APPDATA\${NAME}"
  RMDir /r "$INSTDIR"
  Delete "$SMPROGRAMS\${NAME}.lnk"
  Delete "$DESKTOP\${NAME}.lnk"
  ReadRegStr $0 HKCU "${CLASSES}\.epub" ""
  ${If} $0 == "DeusBookReader.epub"
    DeleteRegValue HKCU "${CLASSES}\.epub" ""
  ${EndIf}
  !insertmacro FORGETS "epub"
  !insertmacro FORGETS "pdf"
  DeleteRegKey HKCU "${CLASSES}\Applications\${EXE}"
  DeleteRegKey HKCU "${KEY}"
  System::Call 'shell32::SHChangeNotify(i 0x8000000, i 0, i 0, i 0)'
SectionEnd
