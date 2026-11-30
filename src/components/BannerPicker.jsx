import { useState } from 'react';
import { Upload } from 'lucide-react';
import { BUILTIN_BANNERS } from '../utils/banners';
import { supabase } from '../supabase/client';
import { useAuth } from '../context/AuthContext';

export default function BannerPicker({ value, onChange }) {
  const { user } = useAuth();
  const [uploading, setUploading] = useState(false);
  const [uploadErr, setUploadErr] = useState('');

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    if (!file.type.startsWith('image/')) {
      setUploadErr('Please select an image file (PNG, JPG, WebP).');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setUploadErr('Banner image must be under 5 MB.');
      return;
    }

    setUploadErr('');
    setUploading(true);
    try {
      const ext = file.name.split('.').pop();
      const path = `${user.id}/banners/${Date.now()}.${ext}`;
      const { error } = await supabase.storage.from('public-media').upload(path, file, {
        upsert: true,
      });
      if (error) throw error;
      const { data } = supabase.storage.from('public-media').getPublicUrl(path);
      onChange(data.publicUrl);
    } catch (err) {
      setUploadErr(err.message || 'Failed to upload banner.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="form-group">
      <label className="form-label">Banner Image (Optional)</label>
      <div className="banner-picker-grid">
        {BUILTIN_BANNERS.map((banner) => (
          <button
            key={banner.id}
            type="button"
            title={banner.name}
            className={`banner-option ${value === banner.url ? 'selected' : ''}`}
            style={{ backgroundImage: `url("${banner.url}")` }}
            onClick={() => onChange(banner.url)}
          />
        ))}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 8 }}>
        <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
          <Upload size={14} />
          {uploading ? 'Uploading...' : 'Upload Custom Banner'}
          <input
            type="file"
            accept="image/*"
            onChange={handleFileUpload}
            disabled={uploading}
            style={{ display: 'none' }}
          />
        </label>
        {value && !BUILTIN_BANNERS.some((b) => b.url === value) && (
          <span className="badge badge-success">Custom banner selected</span>
        )}
      </div>
      {uploadErr && <div className="form-error">{uploadErr}</div>}
    </div>
  );
}
