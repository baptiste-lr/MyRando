@echo off
cd /d "%~dp0"
echo Preparation de MyRando pour Android (quelques minutes la premiere fois)...
call npm install || goto erreur
call npm run android || goto erreur
echo.
echo Termine. Ouverture d'Android Studio...
call npx cap open android
pause
exit /b
:erreur
echo.
echo ERREUR : envoie une capture de cette fenetre.
pause
