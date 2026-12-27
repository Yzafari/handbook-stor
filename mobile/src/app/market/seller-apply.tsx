import React, { useEffect } from 'react';
import { useRouter } from 'expo-router';

export default function SellerApplyRedirect() {
  const router = useRouter();
  useEffect(() => {
    router.replace('/market' as any);
  }, [router]);
  return null;
}