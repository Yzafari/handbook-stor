import { Redirect, type Href } from 'expo-router';

export default function RestrictedIndex() {
  return <Redirect href={'/restricted/marketplace' as Href} />;
}
