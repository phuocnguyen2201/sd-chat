// Per-icon imports keep the other ~1,600 lucide icons out of the bundle (#150).
declare module 'lucide-react-native/dist/esm/icons/*' {
  import type { LucideIcon } from 'lucide-react-native';
  const Icon: LucideIcon;
  export default Icon;
}
