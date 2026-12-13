import React, { useState, useEffect, useRef, useMemo } from 'react';
import { supabase, BUCKET_NAME, MAX_STORAGE_BYTES } from './lib/supabaseClient';
import {
  Folder,
  FileText,
  Image as ImageIcon,
  Film,
  Music,
  Archive,
  File,
  Plus,
  UploadCloud,
  Search,
  Grid,
  List,
  Trash2,
  Download,
  ChevronRight,
  Home,
  X,
  Eye,
  FolderPlus,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ArrowLeft,
  Edit3,
  Link2,
  ArrowUpDown,
  HardDrive,
  Share2,
  Lock,
  Check
} from 'lucide-react';
import './App.css';

const formatBytes = (bytes, decimals = 2) => {
  if (!+bytes) return '0 B';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${sizes[i]}`;
};

const formatDate = (isoString) => {
  if (!isoString) return '';
  const date = new Date(isoString);
  return date.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
};

export default function App() {
  // Deteksi apakah URL mengandung parameter ?share=FOLDER_ID
  const sharedRootId = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('share');
  }, []);

  const isSharedView = Boolean(sharedRootId);

  // 1. State Cinematic Split-Curtain Loader
  const [bootPhase, setBootPhase] = useState('loading'); // 'loading' | 'revealing' | 'done'
  const [bootProgress, setBootProgress] = useState(0);

  // 2. State Database & Navigasi Direktori
  const [items, setItems] = useState([]);
  const [currentFolder, setCurrentFolder] = useState(sharedRootId || null);
  const [breadcrumbs, setBreadcrumbs] = useState([
    { id: sharedRootId || null, name: isSharedView ? 'Shared Folder' : 'Vault' }
  ]);
  const [totalUsedBytes, setTotalUsedBytes] = useState(0);
  const [shareNotFound, setShareNotFound] = useState(false);

  // 3. State UI, Filter & Sorting
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadCountText, setUploadCountText] = useState('');
  const [viewMode, setViewMode] = useState('grid');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState('all');
  const [sortBy, setSortBy] = useState('newest');
  const [isDragging, setIsDragging] = useState(false);

  // 4. State Modal & Notifikasi
  const [showFolderModal, setShowFolderModal] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [renameTarget, setRenameTarget] = useState(null);
  const [renameValue, setRenameValue] = useState('');
  const [shareFolderTarget, setShareFolderTarget] = useState(null);
  const [copiedShare, setCopiedShare] = useState(false);
  const [previewItem, setPreviewItem] = useState(null);
  const [toast, setToast] = useState(null);

  const fileInputRef = useRef(null);

  // Efek Loader Sinematik Pembuka
  useEffect(() => {
    let current = 0;
    const interval = setInterval(() => {
      const step =
        current < 65
          ? Math.floor(Math.random() * 15) + 7
          : Math.floor(Math.random() * 6) + 2;
      current = Math.min(current + step, 100);
      setBootProgress(current);

      if (current === 100) {
        clearInterval(interval);
        setTimeout(() => setBootPhase('revealing'), 320);
        setTimeout(() => setBootPhase('done'), 1120);
      }
    }, 85);

    return () => clearInterval(interval);
  }, []);

  // Ambil metadata folder root saat membuka link Share
  useEffect(() => {
    if (!sharedRootId) return;

    const initSharedFolder = async () => {
      const { data, error } = await supabase
        .from('storage_items')
        .select('id, name, type')
        .eq('id', sharedRootId)
        .eq('type', 'folder')
        .single();

      if (error || !data) {
        setShareNotFound(true);
      } else {
        setBreadcrumbs([{ id: data.id, name: data.name }]);
      }
    };

    initSharedFolder();
  }, [sharedRootId]);

  // Ambil Data Saat Folder Berubah
  useEffect(() => {
    if (bootPhase !== 'loading' && !shareNotFound) {
      fetchItems();
      if (!isSharedView) {
        fetchTotalStorage();
      }
    }
  }, [currentFolder, bootPhase, shareNotFound, isSharedView]);

  const showNotification = (message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3200);
  };

  // Hitung Total Pemakaian Ruang 500 GB (Hanya Mode Pemilik)
  const fetchTotalStorage = async () => {
    try {
      const { data, error } = await supabase
        .from('storage_items')
        .select('size')
        .eq('type', 'file');

      if (error) throw error;
      const total = data.reduce((acc, row) => acc + (row.size || 0), 0);
      setTotalUsedBytes(total);
    } catch (err) {
      console.error('Gagal menghitung kapasitas:', err.message);
    }
  };

  // Ambil Daftar Item pada Folder Aktif
  const fetchItems = async () => {
    setLoading(true);
    try {
      let query = supabase
        .from('storage_items')
        .select('*')
        .order('type', { ascending: false })
        .order('created_at', { ascending: false });

      if (currentFolder === null) {
        query = query.is('parent_id', null);
      } else {
        query = query.eq('parent_id', currentFolder);
      }

      const { data, error } = await query;
      if (error) throw error;
      setItems(data || []);
    } catch (err) {
      showNotification('Gagal memuat data dari Supabase', 'error');
    } finally {
      setLoading(false);
    }
  };

  // Buat Folder Baru (Diblokir di Mode Share)
  const handleCreateFolder = async (e) => {
    e.preventDefault();
    if (isSharedView) return;
    const trimmed = newFolderName.trim();
    if (!trimmed) return;

    try {
      const { error } = await supabase.from('storage_items').insert([
        {
          name: trimmed,
          type: 'folder',
          parent_id: currentFolder,
          size: 0
        }
      ]);

      if (error) throw error;
      setNewFolderName('');
      setShowFolderModal(false);
      showNotification(`Folder "${trimmed}" dibuat`);
      fetchItems();
    } catch (err) {
      showNotification('Gagal membuat folder', 'error');
    }
  };

  // Ganti Nama Folder / File (Diblokir di Mode Share)
  const handleRenameSubmit = async (e) => {
    e.preventDefault();
    if (isSharedView) return;
    const trimmed = renameValue.trim();
    if (!trimmed || !renameTarget) return;

    try {
      const { error } = await supabase
        .from('storage_items')
        .update({ name: trimmed })
        .eq('id', renameTarget.id);

      if (error) throw error;
      setRenameTarget(null);
      setRenameValue('');
      showNotification('Nama berhasil diperbarui');
      fetchItems();
    } catch (err) {
      showNotification('Gagal mengubah nama', 'error');
    }
  };

  // Unggah Multi-Foto & File (Diblokir di Mode Share)
  const handleFileUpload = async (fileList) => {
    if (isSharedView) return;
    const files = Array.from(fileList);
    if (!files.length) return;

    const incomingSize = files.reduce((acc, f) => acc + f.size, 0);
    if (totalUsedBytes + incomingSize > MAX_STORAGE_BYTES) {
      showNotification('Kapasitas 500 GB tidak mencukupi', 'error');
      return;
    }

    setUploading(true);
    setUploadProgress(5);

    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        setUploadCountText(`${i + 1} / ${files.length}`);

        const ext = file.name.split('.').pop();
        const safeBase = file.name
          .replace(/\.[^/.]+$/, '')
          .replace(/[^a-zA-Z0-9_-]/g, '_');
        const storagePath = `${currentFolder || 'root'}/${Date.now()}_${safeBase}.${ext}`;

        const contentType =
          file.type ||
          (['jpg', 'jpeg', 'png', 'webp', 'gif', 'heic'].includes(ext?.toLowerCase())
            ? `image/${ext.toLowerCase() === 'jpg' ? 'jpeg' : ext.toLowerCase()}`
            : 'application/octet-stream');

        const { error: uploadError } = await supabase.storage
          .from(BUCKET_NAME)
          .upload(storagePath, file, {
            contentType,
            cacheControl: '3600',
            upsert: false
          });

        if (uploadError) throw uploadError;

        const { data: urlData } = supabase.storage
          .from(BUCKET_NAME)
          .getPublicUrl(storagePath);

        const { error: dbError } = await supabase.from('storage_items').insert([
          {
            name: file.name,
            type: 'file',
            parent_id: currentFolder,
            size: file.size,
            mime_type: contentType,
            storage_path: storagePath,
            public_url: urlData.publicUrl
          }
        ]);

        if (dbError) throw dbError;
        setUploadProgress(Math.round(((i + 1) / files.length) * 100));
      }

      showNotification(`${files.length} file tersimpan ke Vault`);
      fetchItems();
      fetchTotalStorage();
    } catch (err) {
      console.error('Upload error:', err);
      showNotification(`Gagal unggah: ${err.message || 'Cek izin bucket'}`, 'error');
    } finally {
      setTimeout(() => {
        setUploading(false);
        setUploadProgress(0);
        setUploadCountText('');
      }, 450);
    }
  };

  // Hapus Folder atau File (Diblokir di Mode Share)
  const handleDelete = async (item, e) => {
    e.stopPropagation();
    if (isSharedView) return;
    try {
      if (item.type === 'file' && item.storage_path) {
        await supabase.storage.from(BUCKET_NAME).remove([item.storage_path]);
      }

      const { error } = await supabase
        .from('storage_items')
        .delete()
        .eq('id', item.id);

      if (error) throw error;
      if (previewItem?.id === item.id) setPreviewItem(null);
      showNotification(`"${item.name}" dihapus`);
      fetchItems();
      fetchTotalStorage();
    } catch (err) {
      showNotification('Gagal menghapus item', 'error');
    }
  };

  // Generate & Copy Link Share Folder
  const getFolderShareUrl = (folderId) => {
    return `${window.location.origin}${window.location.pathname}?share=${folderId}`;
  };

  const handleCopyShareFolder = (folderId) => {
    const shareUrl = getFolderShareUrl(folderId);
    navigator.clipboard.writeText(shareUrl);
    setCopiedShare(true);
    showNotification('Link folder (hanya lihat) disalin');
    setTimeout(() => setCopiedShare(false), 2500);
  };

  const handleCopyLink = (url, e) => {
    if (e) e.stopPropagation();
    navigator.clipboard.writeText(url);
    showNotification('Tautan file disalin');
  };

  // Navigasi Folder
  const openFolder = (folder) => {
    setCurrentFolder(folder.id);
    setBreadcrumbs((prev) => [...prev, { id: folder.id, name: folder.name }]);
    setSearchQuery('');
    setActiveFilter('all');
  };

  const navigateBreadcrumb = (index) => {
    const target = breadcrumbs[index];
    setCurrentFolder(target.id);
    setBreadcrumbs(breadcrumbs.slice(0, index + 1));
    setSearchQuery('');
    setActiveFilter('all');
  };

  // Deteksi Tipe File
  const isImageFile = (item) => {
    if (item.mime_type?.startsWith('image/')) return true;
    return /\.(jpg|jpeg|png|gif|webp|svg|bmp)$/i.test(item.name);
  };

  const isVideoFile = (item) => {
    if (item.mime_type?.startsWith('video/')) return true;
    return /\.(mp4|mov|webm|mkv|avi)$/i.test(item.name);
  };

  const renderIcon = (item) => {
    if (item.type === 'folder')
      return <Folder className="item-icon folder-fill" strokeWidth={1.6} />;
    if (isImageFile(item))
      return <ImageIcon className="item-icon" strokeWidth={1.6} />;
    if (isVideoFile(item))
      return <Film className="item-icon" strokeWidth={1.6} />;
    const mime = item.mime_type || '';
    if (mime.startsWith('audio/'))
      return <Music className="item-icon" strokeWidth={1.6} />;
    if (mime.includes('zip') || mime.includes('rar') || mime.includes('7z'))
      return <Archive className="item-icon" strokeWidth={1.6} />;
    if (mime.includes('pdf') || mime.includes('text') || mime.includes('doc'))
      return <FileText className="item-icon" strokeWidth={1.6} />;
    return <File className="item-icon" strokeWidth={1.6} />;
  };

  const processedItems = useMemo(() => {
    return items
      .filter((item) => {
        const matchesSearch = item.name
          .toLowerCase()
          .includes(searchQuery.toLowerCase());
        if (!matchesSearch) return false;

        if (activeFilter === 'folder') return item.type === 'folder';
        if (activeFilter === 'image') return item.type === 'file' && isImageFile(item);
        if (activeFilter === 'video') return item.type === 'file' && isVideoFile(item);
        if (activeFilter === 'doc')
          return (
            item.type === 'file' && !isImageFile(item) && !isVideoFile(item)
          );
        return true;
      })
      .sort((a, b) => {
        if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
        if (sortBy === 'name') return a.name.localeCompare(b.name);
        if (sortBy === 'size') return (b.size || 0) - (a.size || 0);
        return new Date(b.created_at) - new Date(a.created_at);
      });
  }, [items, searchQuery, activeFilter, sortBy]);

  const storagePercentage = Math.min(
    (totalUsedBytes / MAX_STORAGE_BYTES) * 100,
    100
  );

  return (
    <>
      {/* 1. CINEMATIC SPLIT-CURTAIN LOADER */}
      {bootPhase !== 'done' && (
        <div
          className={`pro-loader ${
            bootPhase === 'revealing' ? 'is-revealing' : ''
          }`}
        >
          <div className="curtain-top" />
          <div className="curtain-bottom" />

          <div className="loader-stage">
            <div className="loader-ring">
              <div className="loader-ring-spin" />
              <span className="loader-monogram">N</span>
            </div>

            <div className="loader-text-block">
              <span className="loader-eyebrow">
                {isSharedView ? 'SHARED VAULT • VIEW ONLY' : '500 GB PRIVATE VAULT'}
              </span>
              <h1 className="loader-headline">
                Selamat Datang di Penyimpanan Natanael
              </h1>
            </div>

            <div className="loader-meter">
              <div className="loader-meter-bar">
                <div
                  className="loader-meter-fill"
                  style={{ width: `${bootProgress}%` }}
                />
              </div>
              <div className="loader-meter-info">
                <span>
                  {bootProgress < 45
                    ? 'INITIALIZING SYSTEM'
                    : bootProgress < 88
                    ? 'VERIFYING ACCESS'
                    : 'READY'}
                </span>
                <span className="loader-digits">
                  {String(bootProgress).padStart(3, '0')}%
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. ANTARMUKA UTAMA APLIKASI */}
      <div
        className={`vault-app ${bootPhase !== 'loading' ? 'app-ready' : ''} ${
          isDragging && !isSharedView ? 'drag-active' : ''
        }`}
        onDragOver={(e) => {
          if (isSharedView) return;
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          if (isSharedView) return;
          e.preventDefault();
          setIsDragging(false);
          if (e.dataTransfer.files?.length) {
            handleFileUpload(e.dataTransfer.files);
          }
        }}
      >
        {isDragging && !isSharedView && (
          <div className="drop-overlay">
            <UploadCloud size={52} strokeWidth={1.4} />
            <p>Lepaskan foto atau file di sini</p>
          </div>
        )}

        {toast && (
          <div className={`toast-pill ${toast.type}`}>
            {toast.type === 'error' ? (
              <AlertCircle size={16} />
            ) : (
              <CheckCircle2 size={16} />
            )}
            <span>{toast.message}</span>
          </div>
        )}

        {/* SIDEBAR DESKTOP */}
        <aside className="vault-sidebar">
          <div className="brand-header">
            <div className="brand-logo">N</div>
            <div className="brand-info">
              <h2>NATANAEL</h2>
              <span>{isSharedView ? 'SHARED ACCESS' : 'CLOUD VAULT'}</span>
            </div>
          </div>

          {!isSharedView ? (
            <div className="sidebar-actions">
              <button
                className="btn-primary full-width"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
              >
                <UploadCloud size={18} />
                <span>Unggah File</span>
              </button>

              <button
                className="btn-outline full-width"
                onClick={() => setShowFolderModal(true)}
              >
                <FolderPlus size={18} />
                <span>Folder Baru</span>
              </button>
            </div>
          ) : (
            <div className="shared-badge-box">
              <Lock size={15} />
              <div>
                <strong>Mode Hanya Lihat</strong>
                <span>Akses folder dibagikan</span>
              </div>
            </div>
          )}

          <nav className="sidebar-nav">
            <button
              className={`nav-item ${
                currentFolder === (sharedRootId || null) && activeFilter === 'all'
                  ? 'active'
                  : ''
              }`}
              onClick={() => {
                navigateBreadcrumb(0);
                setActiveFilter('all');
              }}
            >
              <Home size={17} />
              <span>{isSharedView ? 'Folder Dibagikan' : 'Semua Penyimpanan'}</span>
            </button>

            <button
              className={`nav-item ${activeFilter === 'image' ? 'active' : ''}`}
              onClick={() => setActiveFilter('image')}
            >
              <ImageIcon size={17} />
              <span>Galeri Foto</span>
            </button>

            <button
              className={`nav-item ${activeFilter === 'video' ? 'active' : ''}`}
              onClick={() => setActiveFilter('video')}
            >
              <Film size={17} />
              <span>Video</span>
            </button>

            <button
              className={`nav-item ${activeFilter === 'doc' ? 'active' : ''}`}
              onClick={() => setActiveFilter('doc')}
            >
              <FileText size={17} />
              <span>Dokumen & Arsip</span>
            </button>
          </nav>

          {!isSharedView && (
            <div className="storage-widget">
              <div className="storage-header">
                <span className="storage-label">KAPASITAS</span>
                <span className="storage-percent">
                  {storagePercentage.toFixed(2)}%
                </span>
              </div>
              <div className="storage-bar">
                <div
                  className="storage-bar-fill"
                  style={{ width: `${Math.max(storagePercentage, 1.5)}%` }}
                />
              </div>
              <div className="storage-numbers">
                <strong>{formatBytes(totalUsedBytes)}</strong> / 500 GB
              </div>
            </div>
          )}
        </aside>

        {/* KONTEN UTAMA */}
        <main className="vault-main">
          <header className="topbar">
            <div className="search-box">
              <Search size={17} className="search-icon" />
              <input
                type="text"
                placeholder="Cari di folder ini..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button
                  className="clear-search"
                  onClick={() => setSearchQuery('')}
                >
                  <X size={15} />
                </button>
              )}
            </div>

            <div className="topbar-controls">
              {isSharedView ? (
                <div className="view-only-pill">
                  <Lock size={12} />
                  <span>Hanya Lihat</span>
                </div>
              ) : (
                <div className="mobile-capacity-pill">
                  <HardDrive size={12} style={{ marginRight: 5 }} />
                  <span>{formatBytes(totalUsedBytes)}</span>
                  <span className="muted">/ 500 GB</span>
                </div>
              )}

              <button
                className="btn-outline sm"
                title="Urutkan"
                onClick={() =>
                  setSortBy((prev) =>
                    prev === 'newest'
                      ? 'name'
                      : prev === 'name'
                      ? 'size'
                      : 'newest'
                  )
                }
              >
                <ArrowUpDown size={15} />
                <span style={{ textTransform: 'capitalize' }}>
                  {sortBy === 'newest'
                    ? 'Baru'
                    : sortBy === 'name'
                    ? 'Nama'
                    : 'Ukuran'}
                </span>
              </button>

              <div className="view-switcher">
                <button
                  className={viewMode === 'grid' ? 'active' : ''}
                  onClick={() => setViewMode('grid')}
                  title="Grid"
                >
                  <Grid size={17} />
                </button>
                <button
                  className={viewMode === 'list' ? 'active' : ''}
                  onClick={() => setViewMode('list')}
                  title="List"
                >
                  <List size={17} />
                </button>
              </div>
            </div>
          </header>

          {uploading && !isSharedView && (
            <div className="upload-banner">
              <div className="upload-banner-top">
                <span className="upload-status">
                  <Loader2 size={15} className="spin" /> Mengunggah{' '}
                  {uploadCountText}...
                </span>
                <span>{uploadProgress}%</span>
              </div>
              <div className="upload-track">
                <div
                  className="upload-fill"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            </div>
          )}

          {/* BREADCRUMB & FILTER CHIPS */}
          {!shareNotFound && (
            <div
              className="breadcrumb-bar"
              style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                {breadcrumbs.length > 1 && (
                  <button
                    className="back-btn"
                    onClick={() => navigateBreadcrumb(breadcrumbs.length - 2)}
                  >
                    <ArrowLeft size={16} />
                  </button>
                )}
                <div className="breadcrumb-list">
                  {breadcrumbs.map((crumb, idx) => (
                    <React.Fragment key={crumb.id || 'root'}>
                      <button
                        className={`crumb-btn ${
                          idx === breadcrumbs.length - 1 ? 'current' : ''
                        }`}
                        onClick={() => navigateBreadcrumb(idx)}
                      >
                        {crumb.name}
                      </button>
                      {idx < breadcrumbs.length - 1 && (
                        <ChevronRight size={14} className="crumb-sep" />
                      )}
                    </React.Fragment>
                  ))}
                </div>
              </div>

              <div className="filter-pills">
                {[
                  { id: 'all', label: 'Semua' },
                  { id: 'folder', label: 'Folder' },
                  { id: 'image', label: 'Foto' },
                  { id: 'video', label: 'Video' },
                  { id: 'doc', label: 'File' }
                ].map((tab) => (
                  <button
                    key={tab.id}
                    className={`filter-chip ${
                      activeFilter === tab.id ? 'active' : ''
                    }`}
                    onClick={() => setActiveFilter(tab.id)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* AREA DAFTAR FOLDER & FILE */}
          <section className="content-area">
            {shareNotFound ? (
              <div className="state-placeholder empty">
                <div className="empty-circle">
                  <Lock size={28} strokeWidth={1.4} />
                </div>
                <p>Folder tidak ditemukan atau tautan sudah tidak berlaku</p>
              </div>
            ) : loading ? (
              <div className="state-placeholder">
                <Loader2 size={28} className="spin" />
              </div>
            ) : processedItems.length === 0 ? (
              <div className="state-placeholder empty">
                <div className="empty-circle">
                  <Folder size={30} strokeWidth={1.3} />
                </div>
                <p>
                  {searchQuery || activeFilter !== 'all'
                    ? 'Tidak ada item yang cocok'
                    : 'Folder ini kosong'}
                </p>
                {!isSharedView && (
                  <div className="empty-actions">
                    <button
                      className="btn-outline sm"
                      onClick={() => setShowFolderModal(true)}
                    >
                      + Folder
                    </button>
                    <button
                      className="btn-primary sm"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      + Unggah
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className={`items-container ${viewMode}`}>
                {processedItems.map((item) => (
                  <div
                    key={item.id}
                    className="storage-card"
                    onClick={() =>
                      item.type === 'folder'
                        ? openFolder(item)
                        : setPreviewItem(item)
                    }
                  >
                    <div className="card-visual">
                      {item.type === 'file' &&
                      isImageFile(item) &&
                      viewMode === 'grid' ? (
                        <img
                          src={item.public_url}
                          alt={item.name}
                          className="thumb-preview"
                          loading="lazy"
                        />
                      ) : (
                        renderIcon(item)
                      )}
                    </div>

                    <div className="card-details">
                      <h4 className="item-name" title={item.name}>
                        {item.name}
                      </h4>
                      <span className="item-meta">
                        {item.type === 'folder'
                          ? `Folder • ${formatDate(item.created_at)}`
                          : `${formatBytes(item.size)} • ${formatDate(
                              item.created_at
                            )}`}
                      </span>
                    </div>

                    <div className="card-actions">
                      {/* Tombol Share Khusus Folder (Hanya Mode Pemilik) */}
                      {item.type === 'folder' && !isSharedView && (
                        <button
                          className="icon-btn"
                          title="Bagikan Folder (Hanya Lihat)"
                          onClick={(e) => {
                            e.stopPropagation();
                            setShareFolderTarget(item);
                            setCopiedShare(false);
                          }}
                        >
                          <Share2 size={15} />
                        </button>
                      )}

                      {/* Tombol Lihat & Unduh File (Tersedia untuk Pemilik & Tamu) */}
                      {item.type === 'file' && (
                        <>
                          <button
                            className="icon-btn"
                            title="Pratinjau"
                            onClick={(e) => {
                              e.stopPropagation();
                              setPreviewItem(item);
                            }}
                          >
                            <Eye size={15} />
                          </button>
                          <a
                            href={item.public_url}
                            download={item.name}
                            target="_blank"
                            rel="noreferrer"
                            className="icon-btn"
                            title="Unduh"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <Download size={15} />
                          </a>
                        </>
                      )}

                      {/* Tombol Rename & Delete (Hanya Mode Pemilik) */}
                      {!isSharedView && (
                        <>
                          <button
                            className="icon-btn"
                            title="Ubah Nama"
                            onClick={(e) => {
                              e.stopPropagation();
                              setRenameTarget(item);
                              setRenameValue(item.name);
                            }}
                          >
                            <Edit3 size={15} />
                          </button>
                          <button
                            className="icon-btn danger"
                            title="Hapus"
                            onClick={(e) => handleDelete(item, e)}
                          >
                            <Trash2 size={15} />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </main>

        {/* FLOATING ACTION BUTTONS MOBILE (HANYA PEMILIK) */}
        {!isSharedView && (
          <div className="mobile-fab-group">
            <button
              className="fab-secondary"
              onClick={() => setShowFolderModal(true)}
              aria-label="Folder Baru"
            >
              <FolderPlus size={20} />
            </button>
            <button
              className="fab-primary"
              onClick={() => fileInputRef.current?.click()}
              aria-label="Unggah File"
            >
              <Plus size={24} />
            </button>
          </div>
        )}

        {/* INPUT FILE MULTI-UPLOAD */}
        {!isSharedView && (
          <input
            type="file"
            multiple
            accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.xls,.xlsx,.zip,.rar,*/*"
            ref={fileInputRef}
            style={{ display: 'none' }}
            onChange={(e) => {
              handleFileUpload(e.target.files);
              e.target.value = '';
            }}
          />
        )}

        {/* MODAL SHARE FOLDER (VIEW-ONLY LINK) */}
        {shareFolderTarget && (
          <div
            className="modal-backdrop"
            onClick={() => setShareFolderTarget(null)}
          >
            <div className="modal-card" onClick={(e) => e.stopPropagation()}>
              <div className="modal-header">
                <h3>Bagikan Folder</h3>
                <button
                  className="icon-btn"
                  onClick={() => setShareFolderTarget(null)}
                >
                  <X size={18} />
                </button>
              </div>

              <div className="share-info-banner">
                <Lock size={16} />
                <span>
                  Pengunjung dengan tautan ini <strong>hanya dapat melihat & mengunduh</strong> isi folder <strong>"{shareFolderTarget.name}"</strong>.
                </span>
              </div>

              <div className="share-link-box">
                <input
                  type="text"
                  readOnly
                  value={getFolderShareUrl(shareFolderTarget.id)}
                  onFocus={(e) => e.target.select()}
                />
                <button
                  type="button"
                  className="btn-primary sm"
                  onClick={() => handleCopyShareFolder(shareFolderTarget.id)}
                >
                  {copiedShare ? <Check size={15} /> : <Link2 size={15} />}
                  <span>{copiedShare ? 'Tersalin' : 'Salin'}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* MODAL FOLDER BARU */}
        {showFolderModal && !isSharedView && (
          <div
            className="modal-backdrop"
            onClick={() => setShowFolderModal(false)}
          >
            <div className="modal-card" onClick={(e) => e.stopPropagation()}>
              <div className="modal-header">
                <h3>Folder Baru</h3>
                <button
                  className="icon-btn"
                  onClick={() => setShowFolderModal(false)}
                >
                  <X size={18} />
                </button>
              </div>
              <form onSubmit={handleCreateFolder}>
                <input
                  type="text"
                  className="modal-input"
                  placeholder="Nama folder..."
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  autoFocus
                />
                <div className="modal-footer">
                  <button
                    type="button"
                    className="btn-outline"
                    onClick={() => setShowFolderModal(false)}
                  >
                    Batal
                  </button>
                  <button type="submit" className="btn-primary">
                    Simpan
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* MODAL UBAH NAMA */}
        {renameTarget && !isSharedView && (
          <div className="modal-backdrop" onClick={() => setRenameTarget(null)}>
            <div className="modal-card" onClick={(e) => e.stopPropagation()}>
              <div className="modal-header">
                <h3>Ubah Nama</h3>
                <button
                  className="icon-btn"
                  onClick={() => setRenameTarget(null)}
                >
                  <X size={18} />
                </button>
              </div>
              <form onSubmit={handleRenameSubmit}>
                <input
                  type="text"
                  className="modal-input"
                  value={renameValue}
                  onChange={(e) => setRenameValue(e.target.value)}
                  autoFocus
                />
                <div className="modal-footer">
                  <button
                    type="button"
                    className="btn-outline"
                    onClick={() => setRenameTarget(null)}
                  >
                    Batal
                  </button>
                  <button type="submit" className="btn-primary">
                    Perbarui
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* MODAL PRATINJAU FOTO & FILE */}
        {previewItem && (
          <div className="modal-backdrop" onClick={() => setPreviewItem(null)}>
            <div
              className="modal-card preview-modal"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="modal-header">
                <div className="preview-title">
                  <h3>{previewItem.name}</h3>
                  <span>
                    {formatBytes(previewItem.size)} •{' '}
                    {formatDate(previewItem.created_at)}
                  </span>
                </div>
                <div className="preview-actions">
                  {!isSharedView && (
                    <button
                      className="btn-outline sm"
                      onClick={() => handleCopyLink(previewItem.public_url)}
                    >
                      <Link2 size={14} /> Link
                    </button>
                  )}
                  <a
                    href={previewItem.public_url}
                    download={previewItem.name}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-primary sm"
                  >
                    <Download size={14} /> Unduh
                  </a>
                  <button
                    className="icon-btn"
                    onClick={() => setPreviewItem(null)}
                  >
                    <X size={18} />
                  </button>
                </div>
              </div>

              <div className="preview-body">
                {isImageFile(previewItem) ? (
                  <img
                    src={previewItem.public_url}
                    alt={previewItem.name}
                  />
                ) : isVideoFile(previewItem) ? (
                  <video src={previewItem.public_url} controls autoPlay />
                ) : previewItem.mime_type?.startsWith('audio/') ? (
                  <audio src={previewItem.public_url} controls />
                ) : previewItem.mime_type === 'application/pdf' ? (
                  <iframe
                    src={previewItem.public_url}
                    title={previewItem.name}
                  />
                ) : (
                  <div className="no-preview">
                    <File size={48} strokeWidth={1.2} />
                    <p>Pratinjau tidak tersedia untuk format ini</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
}