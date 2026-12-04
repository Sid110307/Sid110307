#!/bin/sh
export DISPLAY=:99
export XDG_CONFIG_HOME=/config
export HOME=/config
export LIBGL_ALWAYS_SOFTWARE=1
export SDL_AUDIODRIVER=dummy
export ALSOFT_DRIVERS=null
export DOTNET_gcServer=0
export LD_LIBRARY_PATH=/game:$LD_LIBRARY_PATH
Xvfb :99 -screen 0 1280x720x24 +extension GLX -nolisten tcp &
sleep 2
cd /game
exec tmux new-session -s smapi -x 200 -y 50 "dotnet StardewModdingAPI.dll; echo SMAPI exited; sleep 5"
