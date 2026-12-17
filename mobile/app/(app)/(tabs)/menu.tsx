import { MenuListScreen } from '@/features/menu/MenuListScreen';

/**
 * Menu tab (shown when Settings > Features > Menu is on). Round 3: it showed a "coming soon"
 * placeholder, so switching Menu on looked broken; it now is the real Menu & recipes list.
 */
export default function MenuTab() {
  return <MenuListScreen showBack={false} />;
}
