import { supabase } from '../supabase/client';
import { getCached, setCached, invalidateCache } from '../utils/cache';

const MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB

export async function getResourcesBySubject(subjectId) {
  const { data, error } = await supabase
    .from('resources')
    .select(
      `
      *,
      owner:profiles!resources_owner_id_fkey(id, username, nickname, avatar_url, is_verified, is_gold_verified, verified_note, affiliated_by, is_platform_owner)
    `
    )
    .eq('subject_id', subjectId)
    .order('created_at', { ascending: false });

  if (error) throw error;
  const list = data || [];
  setCached(`subject_resources:${subjectId}`, list);
  return list;
}

export async function uploadFileResource({ file, ownerId, subjectId, folderId }) {
  if (!file) throw new Error('No file selected.');
  if (file.size > MAX_FILE_SIZE_BYTES) {
    throw new Error('File exceeds the 50 MB upload limit.');
  }

  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const uniquePrefix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const storagePath = `${ownerId}/${subjectId}/${uniquePrefix}_${safeName}`;

  const { error: uploadError } = await supabase.storage
    .from('study-resources')
    .upload(storagePath, file, {
      contentType: file.type || 'application/octet-stream',
      upsert: false,
    });

  if (uploadError) throw uploadError;

  const { data, error: dbError } = await supabase
    .from('resources')
    .insert({
      owner_id: ownerId,
      subject_id: subjectId,
      folder_id: folderId || null,
      file_name: file.name,
      storage_path: storagePath,
      mime_type: file.type || 'application/octet-stream',
      file_size: file.size,
      resource_type: 'file',
      external_url: null,
    })
    .select(
      `
      *,
      owner:profiles!resources_owner_id_fkey(id, username, nickname, avatar_url, is_verified, is_gold_verified, verified_note, affiliated_by, is_platform_owner)
    `
    )
    .single();

  if (dbError) {
    // Rollback storage upload on DB failure
    await supabase.storage.from('study-resources').remove([storagePath]);
    throw dbError;
  }

  return data;
}

export async function addLinkResource({ title, url, ownerId, subjectId, folderId }) {
  let cleanUrl = url.trim();
  if (!/^https?:\/\//i.test(cleanUrl)) {
    cleanUrl = `https://${cleanUrl}`;
  }

  const { data, error } = await supabase
    .from('resources')
    .insert({
      owner_id: ownerId,
      subject_id: subjectId,
      folder_id: folderId || null,
      file_name: title.trim(),
      storage_path: null,
      mime_type: 'text/uri-list',
      file_size: 0,
      resource_type: 'link',
      external_url: cleanUrl,
    })
    .select(
      `
      *,
      owner:profiles!resources_owner_id_fkey(id, username, nickname, avatar_url, is_verified, is_gold_verified, verified_note, affiliated_by, is_platform_owner)
    `
    )
    .single();

  if (error) throw error;
  return data;
}

export async function renameResource(resourceId, newName) {
  const { data, error } = await supabase
    .from('resources')
    .update({ file_name: newName.trim() })
    .eq('id', resourceId)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function moveResource(resourceId, newFolderId) {
  const { data, error } = await supabase
    .from('resources')
    .update({ folder_id: newFolderId || null })
    .eq('id', resourceId)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function deleteResource(resource) {
  if (resource.storage_path) {
    await supabase.storage.from('study-resources').remove([resource.storage_path]);
  }
  const { error } = await supabase.from('resources').delete().eq('id', resource.id);
  if (error) throw error;
}

export async function recordResourceAccess(userId, resourceId) {
  if (!userId || !resourceId) return;
  await supabase
    .from('recent_access')
    .upsert(
      { user_id: userId, resource_id: resourceId, accessed_at: new Date().toISOString() },
      { onConflict: 'user_id,resource_id' }
    );
}

/**
 * Preview a file in a new browser tab using a short-lived signed URL (inline, not forced download).
 */
export async function getPreviewSignedUrl(resource, userId) {
  if (resource.resource_type === 'link') {
    recordResourceAccess(userId, resource.id).catch(() => {});
    return resource.external_url;
  }

  const cacheKey = `signed_preview:${resource.storage_path}`;
  const cachedUrl = getCached(cacheKey, 240000); // 4 minutes (URL valid for 5m)
  if (cachedUrl) {
    recordResourceAccess(userId, resource.id).catch(() => {});
    return cachedUrl;
  }

  const { data, error } = await supabase.storage
    .from('study-resources')
    .createSignedUrl(resource.storage_path, 300); // 5-minute signed URL

  if (error) throw error;
  setCached(cacheKey, data.signedUrl);
  recordResourceAccess(userId, resource.id).catch(() => {});
  return data.signedUrl;
}

/**
 * Download the original file preserving the displayed filename.
 */
export async function downloadFileResource(resource, userId) {
  const { data, error } = await supabase.storage
    .from('study-resources')
    .createSignedUrl(resource.storage_path, 120, {
      download: resource.file_name,
    });

  if (error) throw error;
  recordResourceAccess(userId, resource.id).catch(() => {});

  const link = document.createElement('a');
  link.href = data.signedUrl;
  link.download = resource.file_name;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export async function getRecentResources(userId) {
  // Run both queries in parallel for faster loading
  const [{ data: accessed }, { data: uploaded }] = await Promise.all([
    supabase
      .from('recent_access')
      .select(
        `
        accessed_at,
        resource:resources(
          *,
          owner:profiles!resources_owner_id_fkey(id, username, nickname, avatar_url, is_verified, is_gold_verified, verified_note, affiliated_by, is_platform_owner),
          subject:subjects(id, name, owner_id)
        )
      `
      )
      .eq('user_id', userId)
      .order('accessed_at', { ascending: false })
      .limit(30),
    supabase
      .from('resources')
      .select(
        `
        *,
        owner:profiles!resources_owner_id_fkey(id, username, nickname, avatar_url, is_verified, is_gold_verified, verified_note, affiliated_by, is_platform_owner),
        subject:subjects(id, name, owner_id)
      `
      )
      .order('created_at', { ascending: false })
      .limit(30),
  ]);

  const seen = new Set();
  const combined = [];

  for (const row of accessed || []) {
    if (row.resource && !seen.has(row.resource.id)) {
      seen.add(row.resource.id);
      combined.push({ ...row.resource, last_accessed_at: row.accessed_at });
    }
  }
  for (const res of uploaded || []) {
    if (!seen.has(res.id)) {
      seen.add(res.id);
      combined.push({ ...res, last_accessed_at: res.created_at });
    }
  }

  return combined;
}
