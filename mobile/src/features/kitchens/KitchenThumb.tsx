import { Image } from 'react-native';
import { UtensilsCrossed } from 'lucide-react-native';
import { radius } from '@/lib/theme';
import { imageSource } from '@/features/media/usePhotos';

interface KitchenThumbProps {
  /** The kitchen's stored image URL; the icon is shown when it is null or cannot be used. */
  imageUrl?: string | null;
  iconColor: string;
  size?: number;
}

/** The kitchen's image when one is set (round 3, R2), otherwise the kitchen icon. */
export function KitchenThumb({ imageUrl, iconColor, size = 36 }: KitchenThumbProps) {
  const uri = imageSource(imageUrl);
  if (uri) {
    return (
      <Image
        source={{ uri }}
        style={{ width: size, height: size, borderRadius: radius.md }}
        accessibilityIgnoresInvertColors
      />
    );
  }
  return <UtensilsCrossed size={size / 2} color={iconColor} strokeWidth={1.75} />;
}
