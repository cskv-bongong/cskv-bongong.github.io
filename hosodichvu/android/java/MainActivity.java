package vn.cskvbongong.hoso;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.ParcelFileDescriptor;
import android.print.PageRange;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintDocumentInfo;
import android.print.PrintManager;
import android.util.Base64;
import android.webkit.JavascriptInterface;

import androidx.print.PrintHelper;

import com.getcapacitor.BridgeActivity;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

/**
 * App Hồ sơ: thêm chức năng IN của Android cho trang web trong app.
 * Trang web gọi window.InHoSo.inFile(tên, loại, nội dung base64) → mở hộp thoại in
 * của Android, chọn máy in trong cùng wifi (cần dịch vụ in của máy in, ví dụ Mopria).
 */
public class MainActivity extends BridgeActivity {

  @Override
  public void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);
    getBridge().getWebView().addJavascriptInterface(new CauNoiIn(), "InHoSo");
  }

  /** Cầu nối cho trang web gọi sang Android */
  public class CauNoiIn {
    @JavascriptInterface
    public void inFile(final String ten, final String loai, final String base64) {
      final byte[] du;
      try {
        du = Base64.decode(base64, Base64.DEFAULT);
      } catch (Exception e) {
        return;
      }
      final String ten2 = (ten == null || ten.isEmpty()) ? "ket-qua" : ten;
      runOnUiThread(new Runnable() {
        @Override
        public void run() {
          try {
            if (loai != null && loai.startsWith("image/")) {
              Bitmap bm = BitmapFactory.decodeByteArray(du, 0, du.length);
              if (bm == null) return;
              PrintHelper ph = new PrintHelper(MainActivity.this);
              ph.setScaleMode(PrintHelper.SCALE_MODE_FIT);
              ph.printBitmap(ten2, bm);
            } else {
              File f = new File(getCacheDir(), "in-ho-so.pdf");
              OutputStream os = new FileOutputStream(f);
              os.write(du);
              os.close();
              PrintManager pm = (PrintManager) getSystemService(PRINT_SERVICE);
              if (pm == null) return;
              pm.print(ten2, new PdfAdapter(f, ten2), new PrintAttributes.Builder().build());
            }
          } catch (Exception e) {
            // không in được thì thôi, trang web đã có nút Tải về / xem trên máy tính
          }
        }
      });
    }
  }

  /** Đưa đúng file PDF gốc cho hệ thống in, không vẽ lại nên không mờ chữ */
  private static class PdfAdapter extends PrintDocumentAdapter {
    private final File file;
    private final String ten;

    PdfAdapter(File file, String ten) {
      this.file = file;
      this.ten = ten;
    }

    @Override
    public void onLayout(PrintAttributes cu, PrintAttributes moi, CancellationSignal huy,
                         LayoutResultCallback cb, Bundle extras) {
      if (huy != null && huy.isCanceled()) {
        cb.onLayoutCancelled();
        return;
      }
      PrintDocumentInfo info = new PrintDocumentInfo.Builder(ten)
          .setContentType(PrintDocumentInfo.CONTENT_TYPE_DOCUMENT)
          .setPageCount(PrintDocumentInfo.PAGE_COUNT_UNKNOWN)
          .build();
      cb.onLayoutFinished(info, true);
    }

    @Override
    public void onWrite(PageRange[] trang, ParcelFileDescriptor dich, CancellationSignal huy,
                        WriteResultCallback cb) {
      InputStream in = null;
      OutputStream out = null;
      try {
        in = new FileInputStream(file);
        out = new FileOutputStream(dich.getFileDescriptor());
        byte[] dem = new byte[16384];
        int n;
        while ((n = in.read(dem)) > 0) {
          if (huy != null && huy.isCanceled()) {
            cb.onWriteCancelled();
            return;
          }
          out.write(dem, 0, n);
        }
        cb.onWriteFinished(new PageRange[]{PageRange.ALL_PAGES});
      } catch (Exception e) {
        cb.onWriteFailed(e.getMessage());
      } finally {
        try { if (in != null) in.close(); } catch (Exception ignored) {}
        try { if (out != null) out.close(); } catch (Exception ignored) {}
      }
    }
  }
}
