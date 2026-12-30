@echo off
rem Starts the agent and starts it again if it stops. The options are in agent-args.txt, one line.
cd /d "%~dp0"
set /p ARGS=<agent-args.txt
:again
node agent.js %ARGS% --log-file agent.log
timeout /t 5 /nobreak >nul
goto again
