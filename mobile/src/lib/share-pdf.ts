import { Alert } from 'react-native';

type Translate = (key: string, opts?: Record<string, string>) => string;

/**
 * Render HTML to a PDF and open the system share sheet (save to Files, WhatsApp, email…).
 * When sharing is unavailable, tells the chef where the file was saved.
 *
 * `fallbackHtml` (UI feedback, 28 Dec): the same document without photos. Big embedded photos
 * can make the print engine fail on some phones; the PDF is then made without them rather than
 * failing.
 */
export async function sharePdf(
  html: string,
  dialogTitle: string,
  t: Translate,
  fallbackHtml?: string,
): Promise<void> {
  try {
    // Dynamic import so the module load doesn't fail on old builds without the packages
    const Print = await import('expo-print').then((m) => m.default ?? m);
    const Sharing = await import('expo-sharing').then((m) => m.default ?? m);

    let uri: string;
    try {
      ({ uri } = await Print.printToFileAsync({ html }));
    } catch (error) {
      if (fallbackHtml === undefined || fallbackHtml === html) throw error;
      ({ uri } = await Print.printToFileAsync({ html: fallbackHtml }));
    }

    const isAvailable = await Sharing.isAvailableAsync();
    if (isAvailable) {
      await Sharing.shareAsync(uri, {
        mimeType: 'application/pdf',
        dialogTitle,
        UTI: 'com.adobe.pdf',
      });
    } else {
      Alert.alert(t('orders.sharingUnavailable'), t('orders.pdfSavedTo', { uri }));
    }
  } catch {
    Alert.alert(t('orders.pdfError'), t('orders.pdfErrorDesc'));
  }
}
