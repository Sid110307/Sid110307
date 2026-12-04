FROM mcr.microsoft.com/dotnet/runtime:6.0-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
    xvfb tmux libsdl2-2.0-0 libopenal1 libfaudio0 libgl1 libglx-mesa0 libgl1-mesa-dri libegl1 libgles2 libfontconfig1 libfreetype6 ca-certificates \
    && rm -rf /var/lib/apt/lists/*
COPY entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh
ENTRYPOINT ["/entrypoint.sh"]
