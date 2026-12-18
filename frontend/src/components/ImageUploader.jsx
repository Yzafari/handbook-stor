import { useState } from 'react';

export default function ImageUploader({ productId, currentImageUrl, onUploaded }) {
  const [preview, setPreview] = useState(currentImageUrl || null);
  const [loading, setLoading] = useState(false);

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      alert('File too large (max 2MB)');
      return;
    }
    setPreview(URL.createObjectURL(file));
    setLoading(true);
    try {
      const form = new FormData();
      form.append('image', file);
      const res = await fetch(`/api/v1/market/seller/products/${productId}/image`, {
        method: 'POST',
        body: form,
      });
      const data = await res.json();
      if (data.imageUrl) {
        onUploaded?.(data.imageUrl);
        setPreview(data.imageUrl);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      {preview && <img src={preview} alt="product" className="h-32 w-32 object-cover" />}
      <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleFile} disabled={loading} />
      {loading && <span>Uploading...</span>}
    </div>
  );
}