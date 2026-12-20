#!/bin/bash

TARGET='/opt/Alpha Board/alpha-board'

if type update-alternatives >/dev/null 2>&1; then
    update-alternatives --remove 'alpha-board' "$TARGET" || true
fi

# Drop a leftover launcher if the alternatives entry is already gone.
if [ -L '/usr/bin/alpha-board' ] || [ -e '/usr/bin/alpha-board' ]; then
    rm -f '/usr/bin/alpha-board'
fi

if hash update-desktop-database >/dev/null 2>&1; then
    update-desktop-database /usr/share/applications || true
fi
