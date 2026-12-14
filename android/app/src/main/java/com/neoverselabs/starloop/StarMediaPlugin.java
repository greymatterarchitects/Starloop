package com.neoverselabs.starloop;

import android.content.ClipData;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.widget.Toast;
import androidx.core.content.FileProvider;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;

/** Share cards and reels with the Android share sheet, and save them to the phone's gallery. */
@CapacitorPlugin(name = "StarMedia")
public class StarMediaPlugin extends Plugin {

    /** Opens the share sheet with text and, optionally, one image or video. */
    @PluginMethod
    public void share(PluginCall call) {
        try {
            String data = call.getString("data");
            Intent send = new Intent(Intent.ACTION_SEND);
            send.putExtra(Intent.EXTRA_TEXT, call.getString("text", ""));
            send.putExtra(Intent.EXTRA_SUBJECT, call.getString("title", ""));
            if (data == null) {
                send.setType("text/plain");
            } else {
                attach(send, Base64.decode(data, Base64.DEFAULT), name(call), mime(call));
            }
            open(send);
            call.resolve();
        } catch (Exception e) {
            call.reject("Could not share. Please try again");
        }
    }

    /** Saves an image to Pictures/StarLoop or a video to Movies/StarLoop. */
    @PluginMethod
    public void save(PluginCall call) {
        try {
            byte[] bytes = Base64.decode(call.getString("data", ""), Base64.DEFAULT);
            String mime = mime(call);
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
                // Android 8 and 9 need a storage permission for the gallery; the share sheet offers "save" without one.
                Intent send = new Intent(Intent.ACTION_SEND);
                attach(send, bytes, name(call), mime);
                open(send);
                call.resolve();
                return;
            }
            boolean video = mime.startsWith("video/");
            ContentValues values = new ContentValues();
            values.put(MediaStore.MediaColumns.DISPLAY_NAME, name(call));
            values.put(MediaStore.MediaColumns.MIME_TYPE, mime);
            values.put(
                MediaStore.MediaColumns.RELATIVE_PATH,
                (video ? Environment.DIRECTORY_MOVIES : Environment.DIRECTORY_PICTURES) + "/StarLoop"
            );
            values.put(MediaStore.MediaColumns.IS_PENDING, 1);
            ContentResolver resolver = getContext().getContentResolver();
            Uri uri = resolver.insert(
                video ? MediaStore.Video.Media.EXTERNAL_CONTENT_URI : MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
                values
            );
            if (uri == null) throw new IOException("No gallery");
            try (OutputStream out = resolver.openOutputStream(uri)) {
                if (out == null) throw new IOException("No gallery");
                out.write(bytes);
            } catch (Exception e) {
                resolver.delete(uri, null, null);
                throw e;
            }
            ContentValues ready = new ContentValues();
            ready.put(MediaStore.MediaColumns.IS_PENDING, 0);
            resolver.update(uri, ready, null, null);
            getActivity().runOnUiThread(() ->
                Toast.makeText(getContext(), "Saved to your gallery", Toast.LENGTH_SHORT).show()
            );
            call.resolve();
        } catch (Exception e) {
            call.reject("Could not save. Please try again");
        }
    }

    private void attach(Intent send, byte[] bytes, String name, String mime) throws IOException {
        File dir = new File(getContext().getCacheDir(), "shared");
        File[] old = dir.listFiles();
        if (old != null) for (File f : old) if (System.currentTimeMillis() - f.lastModified() > 3600_000) f.delete();
        if (!dir.exists() && !dir.mkdirs()) throw new IOException("No cache folder");
        File file = new File(dir, name);
        try (FileOutputStream out = new FileOutputStream(file)) {
            out.write(bytes);
        }
        Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
        send.setType(mime);
        send.putExtra(Intent.EXTRA_STREAM, uri);
        send.setClipData(ClipData.newRawUri(name, uri));
        send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
    }

    private void open(Intent send) {
        getActivity().runOnUiThread(() -> getActivity().startActivity(Intent.createChooser(send, "Share")));
    }

    /** A plain file name: no folders or odd characters. */
    private static String name(PluginCall call) {
        return call.getString("filename", "starloop.png").replaceAll("[^A-Za-z0-9._-]", "-");
    }

    private static String mime(PluginCall call) {
        return call.getString("mime", "image/png").split(";")[0];
    }
}
