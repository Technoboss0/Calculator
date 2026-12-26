import com.android.apksig.ApkSigner;
import com.android.apksig.ApkVerifier;
import java.io.File;
import java.io.FileInputStream;
import java.security.KeyStore;
import java.security.PrivateKey;
import java.security.cert.X509Certificate;
import java.util.List;

/** Usage: Sign keystore password in.apk out.apk */
public class Sign {
    public static void main(String[] a) throws Exception {
        KeyStore store = KeyStore.getInstance("PKCS12");
        try (FileInputStream in = new FileInputStream(a[0])) { store.load(in, a[1].toCharArray()); }
        PrivateKey key = (PrivateKey) store.getKey("khedut", a[1].toCharArray());
        X509Certificate cert = (X509Certificate) store.getCertificate("khedut");
        new ApkSigner.Builder(List.of(new ApkSigner.SignerConfig.Builder("khedut", key, List.of(cert)).build()))
            .setInputApk(new File(a[2])).setOutputApk(new File(a[3])).setMinSdkVersion(26).build().sign();
        ApkVerifier.Result r = new ApkVerifier.Builder(new File(a[3])).build().verify();
        System.out.println("Signature valid: " + r.isVerified() + " " + r.getErrors());
        if (!r.isVerified()) System.exit(1);
    }
}
