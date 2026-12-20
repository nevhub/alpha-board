#!/bin/bash

TARGET='/opt/Alpha Board/alpha-board'

if type update-alternatives >/dev/null 2>&1; then
    if [ -L '/usr/bin/alpha-board' ] && [ "$(readlink '/usr/bin/alpha-board')" != '/etc/alternatives/alpha-board' ]; then
        rm -f '/usr/bin/alpha-board'
    fi
    update-alternatives --install '/usr/bin/alpha-board' 'alpha-board' "$TARGET" 100 || ln -sf "$TARGET" '/usr/bin/alpha-board'
else
    ln -sf "$TARGET" '/usr/bin/alpha-board'
fi

# Use the SUID sandbox helper only when user namespaces are unavailable.
if ! { [[ -L /proc/self/ns/user ]] && unshare --user true; }; then
    chmod 4755 '/opt/Alpha Board/chrome-sandbox' || true
else
    chmod 0755 '/opt/Alpha Board/chrome-sandbox' || true
fi

if hash update-mime-database >/dev/null 2>&1; then
    update-mime-database /usr/share/mime || true
fi

if hash update-desktop-database >/dev/null 2>&1; then
    update-desktop-database /usr/share/applications || true
fi
