package com.alphaboard.tablet;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import java.io.File;
import java.io.FileNotFoundException;

public class UpdateFileProvider extends ContentProvider {
    static final String AUTHORITY = "com.alphaboard.tablet.updates";

    @Override
    public boolean onCreate() {
        return true;
    }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        File file = resolve(uri);
        return ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY);
    }

    @Override
    public String getType(Uri uri) {
        return "application/vnd.android.package-archive";
    }

    @Override
    public Cursor query(Uri uri, String[] projection, String selection, String[] selectionArgs, String sortOrder) {
        return null;
    }

    @Override
    public Uri insert(Uri uri, ContentValues values) {
        return null;
    }

    @Override
    public int delete(Uri uri, String selection, String[] selectionArgs) {
        return 0;
    }

    @Override
    public int update(Uri uri, ContentValues values, String selection, String[] selectionArgs) {
        return 0;
    }

    private File resolve(Uri uri) throws FileNotFoundException {
        if (getContext() == null || uri == null) {
            throw new FileNotFoundException("No update file is ready.");
        }
        String name = uri.getLastPathSegment();
        if (name == null || !name.matches("Alpha-Board-Tablet-.+\\.apk")) {
            throw new FileNotFoundException("Unexpected update file name.");
        }
        File dir = new File(getContext().getCacheDir(), "updates");
        File file = new File(dir, name);
        try {
            String dirPath = dir.getCanonicalPath();
            String filePath = file.getCanonicalPath();
            if (!filePath.startsWith(dirPath + File.separator) || !file.isFile()) {
                throw new FileNotFoundException("The downloaded update is missing.");
            }
        } catch (FileNotFoundException err) {
            throw err;
        } catch (Exception err) {
            throw new FileNotFoundException("The downloaded update is missing.");
        }
        return file;
    }
}
