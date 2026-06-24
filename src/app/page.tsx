'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import * as XLSX from 'xlsx';
import {
  Brain,
  Search,
  LogOut,
  Download,
  Trash2,
  Edit2,
  ExternalLink,
  Calendar,
  X,
  Filter,
  Sparkles,
  BookOpen,
  Check,
  Tag,
  Clock,
  Globe,
  Plus
} from 'lucide-react';

interface Bookmark {
  id: string;
  source_url: string;
  platform: string;
  title: string;
  extracted_text: string;
  user_notes: string;
  bucket_id: string;
  bucketName: string;
  created_at: string;
  similarity?: number;
  searchMethod?: 'semantic' | 'keyword' | 'hybrid';
}

interface Bucket {
  id: string;
  name: string;
  itemCount?: number;
}

export default function DashboardPage() {
  const router = useRouter();
  const [userId, setUserId] = useState<string | null>(null);
  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [buckets, setBuckets] = useState<Bucket[]>([]);
  const [selectedBucketId, setSelectedBucketId] = useState<string>('all');
  
  // Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchType, setSearchType] = useState<'hybrid' | 'semantic' | 'keyword'>('hybrid');
  
  // Modal states
  const [activeModalBookmark, setActiveModalBookmark] = useState<Bookmark | null>(null);
  const [editedNotes, setEditedNotes] = useState('');
  const [editedBucketId, setEditedBucketId] = useState('');
  const [savingChanges, setSavingChanges] = useState(false);

  // General loading states
  const [loading, setLoading] = useState(true);
  const [searching, setSearching] = useState(false);

  // New category state
  const [showNewBucketInput, setShowNewBucketInput] = useState(false);
  const [newBucketName, setNewBucketName] = useState('');
  const [creatingBucket, setCreatingBucket] = useState(false);

  // 1. Authenticate and initialize dashboard session
  useEffect(() => {
    async function checkSession() {
      try {
        const res = await fetch('/api/auth/session');
        const data = await res.json();
        if (!data.authenticated) {
          router.push('/login');
        } else {
          setUserId(data.userId);
        }
      } catch (err) {
        console.error('Session validation error:', err);
        router.push('/login');
      }
    }
    checkSession();
  }, [router]);

  // 2. Fetch bookmarks and buckets
  const fetchData = useCallback(async (bucketFilter = 'all') => {
    if (!userId) return;
    setLoading(true);
    try {
      // Fetch Buckets
      const bucketsRes = await fetch('/api/buckets');
      const bucketsData = await bucketsRes.json();
      
      // Fetch Bookmarks
      const url = bucketFilter === 'all' 
        ? '/api/bookmarks' 
        : `/api/bookmarks?bucketId=${bucketFilter}`;
      const bookmarksRes = await fetch(url);
      const bookmarksData = await bookmarksRes.json();

      setBookmarks(bookmarksData);

      // Compute item counts per bucket locally to display in sidebar
      const updatedBuckets = bucketsData.map((bucket: Bucket) => {
        const count = bookmarksData.filter((b: Bookmark) => b.bucket_id === bucket.id).length;
        // If we are filtering by all, the query returned all. If we are filtering by a specific bucket, 
        // we might not know the exact count, so we fetch all bookmarks initially to get counts, or calculate on the fly.
        return {
          ...bucket,
          itemCount: count
        };
      });

      // To get accurate counts, we can fetch count of all bookmarks or compute
      // For simplicity, we just count from the loaded list if we fetch all.
      // If a bucket filter is applied, we calculate counts based on what was cached, but a better approach
      // is to fetch counts or compute from a full fetch. Let's compute counts:
      if (bucketFilter === 'all') {
        setBuckets(
          bucketsData.map((b: Bucket) => ({
            ...b,
            itemCount: bookmarksData.filter((bk: Bookmark) => bk.bucket_id === b.id).length
          }))
        );
      } else {
        setBuckets(bucketsData);
      }
    } catch (err) {
      console.error('Failed to load dashboard data:', err);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  // Reload data when session is established or bucket filter changes
  useEffect(() => {
    if (userId) {
      // If we change bucket filter, reload.
      // If we have search query active, we don't fetch plain list, search endpoint handles it.
      if (!searchQuery) {
        fetchData(selectedBucketId);
      }
    }
  }, [userId, selectedBucketId, searchQuery, fetchData]);

  // 3. Hybrid search implementation
  const handleSearch = useCallback(async () => {
    if (!queryHasText()) {
      fetchData(selectedBucketId);
      return;
    }

    setSearching(true);
    try {
      const url = `/api/search?q=${encodeURIComponent(searchQuery)}&type=${searchType}&bucketId=${selectedBucketId}`;
      const res = await fetch(url);
      const data = await res.json();
      setBookmarks(data);
    } catch (err) {
      console.error('Search query failed:', err);
    } finally {
      setSearching(false);
    }
  }, [searchQuery, searchType, selectedBucketId, fetchData]);

  // Trigger search on query/type changes (de-bounced or manual)
  useEffect(() => {
    const delayDebounce = setTimeout(() => {
      if (searchQuery.trim()) {
        handleSearch();
      }
    }, 400); // 400ms debounce
    return () => clearTimeout(delayDebounce);
  }, [searchQuery, searchType, handleSearch]);

  const queryHasText = () => searchQuery.trim().length > 0;

  // 4. Update bookmark notes & category
  const handleOpenEditModal = (bookmark: Bookmark) => {
    setActiveModalBookmark(bookmark);
    setEditedNotes(bookmark.user_notes || '');
    setEditedBucketId(bookmark.bucket_id || 'null');
  };

  const handleSaveChanges = async () => {
    if (!activeModalBookmark) return;
    setSavingChanges(true);

    try {
      const res = await fetch(`/api/bookmarks/${activeModalBookmark.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_notes: editedNotes,
          bucket_id: editedBucketId
        })
      });

      if (res.ok) {
        // Update local state
        const updatedBookmark = await res.json();
        const newBucketName = buckets.find(b => b.id === editedBucketId)?.name || 'Uncategorized';
        
        setBookmarks(prev => prev.map(b => b.id === activeModalBookmark.id 
          ? { ...b, user_notes: editedNotes, bucket_id: editedBucketId === 'null' ? '' : editedBucketId, bucketName: editedBucketId === 'null' ? 'Uncategorized' : newBucketName } 
          : b
        ));
        
        setActiveModalBookmark(null);
      } else {
        alert('Failed to save changes.');
      }
    } catch (err) {
      console.error('Error saving changes:', err);
    } finally {
      setSavingChanges(false);
    }
  };

  // 5. Delete bookmark
  const handleDeleteBookmark = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation(); // prevent opening details modal
    if (!confirm('Are you sure you want to permanently delete this bookmark?')) return;

    try {
      const res = await fetch(`/api/bookmarks/${id}`, { method: 'DELETE' });
      if (res.ok) {
        setBookmarks(prev => prev.filter(b => b.id !== id));
      } else {
        alert('Failed to delete bookmark.');
      }
    } catch (err) {
      console.error('Failed to delete bookmark:', err);
    }
  };

  // 6. Excel Export Utility
  const handleExportToExcel = () => {
    if (bookmarks.length === 0) {
      alert('No bookmarks to export.');
      return;
    }

    const dataToExport = bookmarks.map(b => ({
      Title: b.title,
      Platform: b.platform,
      'Source URL': b.source_url,
      Category: b.bucketName,
      'Summary / Personal Notes': b.user_notes,
      'Date Saved': new Date(b.created_at).toLocaleString(),
    }));

    const worksheet = XLSX.utils.json_to_sheet(dataToExport);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Brain Library');
    
    // Auto-fit column widths
    const maxLens = dataToExport.reduce((acc, row) => {
      Object.keys(row).forEach(key => {
        const valStr = String(row[key as keyof typeof row] || '');
        acc[key] = Math.max(acc[key] || 10, valStr.length);
      });
      return acc;
    }, {} as Record<string, number>);
    
    worksheet['!cols'] = Object.keys(maxLens).map(key => ({
      wch: Math.min(50, maxLens[key] + 2) // Cap column width at 50 for readability
    }));

    XLSX.writeFile(workbook, `Second_Brain_Library_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  // 7. Session Logout
  const handleLogout = async () => {
    try {
      const res = await fetch('/api/auth/logout', { method: 'POST' });
      if (res.ok) {
        router.push('/login');
      }
    } catch (err) {
      console.error('Logout error:', err);
    }
  };

  // 8. Create a New Category Bucket
  const handleCreateBucket = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = newBucketName.trim();
    if (!trimmedName) return;
    setCreatingBucket(true);

    try {
      const res = await fetch('/api/buckets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: trimmedName })
      });

      const data = await res.json();

      if (res.ok) {
        // Append new bucket and sort alphabetically
        setBuckets(prev => [...prev, { ...data, itemCount: 0 }].sort((a, b) => a.name.localeCompare(b.name)));
        setNewBucketName('');
        setShowNewBucketInput(false);
      } else {
        alert(data.error || 'Failed to create category.');
      }
    } catch (err) {
      console.error('Error creating bucket:', err);
      alert('Failed to connect to server.');
    } finally {
      setCreatingBucket(false);
    }
  };

  // 9. Delete a Category Bucket (migrating contents to General)
  const handleDeleteBucket = async (id: string, name: string, e: React.MouseEvent) => {
    e.stopPropagation(); // prevent selecting the bucket when clicking delete
    
    if (name.toLowerCase() === 'general') {
      alert('The fallback "General" category cannot be deleted.');
      return;
    }

    const confirmMsg = `Are you sure you want to delete the category "#${name}"?\n\nAll saved items inside it will be automatically moved to the "#General" category.`;
    if (!confirm(confirmMsg)) {
      return;
    }

    try {
      const res = await fetch(`/api/buckets/${id}`, {
        method: 'DELETE'
      });
      const data = await res.json();

      if (res.ok) {
        // If we were currently filtering by the deleted bucket, reset filter to 'all'
        const nextFilter = selectedBucketId === id ? 'all' : selectedBucketId;
        setSelectedBucketId(nextFilter);
        // Re-fetch all data (re-fetches both the updated buckets list and the updated bookmarks list)
        await fetchData(nextFilter);
      } else {
        alert(data.error || 'Failed to delete category.');
      }
    } catch (err) {
      console.error('Error deleting category:', err);
      alert('Failed to connect to server.');
    }
  };

  const getPlatformBadgeClass = (platform: string) => {
    switch (platform) {
      case 'Reddit': return 'badge-reddit';
      case 'YouTube': return 'badge-youtube';
      case 'X': return 'badge-x';
      case 'Instagram': return 'badge-instagram';
      default: return 'badge-web';
    }
  };

  const getPlatformIcon = (platform: string) => {
    switch (platform) {
      case 'Reddit': return '👽';
      case 'YouTube': return '📺';
      case 'X': return '🐦';
      case 'Instagram': return '📸';
      default: return '🌐';
    }
  };

  return (
    <div className="min-h-screen flex flex-col font-sans bg-[#070a13] relative">
      
      {/* Top Brand Navbar */}
      <header className="sticky top-0 z-40 w-full glass-panel border-b border-white/5 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-violet-600 to-cyan-500 flex items-center justify-center shadow-md shadow-violet-500/10 border border-white/10">
            <Brain className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-white to-slate-300">
              XRIY
            </h1>
            <p className="text-2xs text-violet-400 font-mono tracking-wider uppercase">Vault Dashboard</p>
          </div>
        </div>

        {/* User Info & Actions */}
        <div className="flex items-center gap-4">
          {userId && (
            <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-900/60 border border-slate-800 text-xs text-slate-400">
              <Clock className="w-3.5 h-3.5 text-violet-400" />
              <span>Vault ID: <strong className="text-slate-200">{userId}</strong></span>
            </div>
          )}
          
          <button
            onClick={handleExportToExcel}
            className="flex items-center gap-2 bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-800 text-xs font-semibold px-3.5 py-2 rounded-xl active:scale-[0.98] transition-all duration-200 cursor-pointer"
            title="Export library to Excel"
          >
            <Download className="w-4 h-4 text-cyan-400" />
            <span className="hidden sm:inline">Export Library</span>
          </button>

          <button
            onClick={handleLogout}
            className="flex items-center gap-2 bg-red-950/25 hover:bg-red-900/30 text-red-400 border border-red-500/15 text-xs font-semibold px-3.5 py-2 rounded-xl active:scale-[0.98] transition-all duration-200 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </div>
      </header>

      {/* Main Dashboard Layout */}
      <div className="flex-1 flex flex-col md:flex-row max-w-7xl w-full mx-auto p-4 md:p-6 gap-6 relative z-10">
        
        {/* Left Sidebar: Bucket list */}
        <aside className="w-full md:w-64 shrink-0 flex flex-col gap-4">
          <div className="glass-card rounded-2xl p-5 border border-white/5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xs font-semibold text-slate-400 uppercase tracking-widest flex items-center gap-2">
                <Filter className="w-3.5 h-3.5 text-violet-400" />
                Categories
              </h2>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setShowNewBucketInput(prev => !prev)}
                  className="p-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-850 text-slate-400 hover:text-violet-400 cursor-pointer transition-colors"
                  title="Create new category"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
                <span className="text-2xs bg-violet-500/10 text-violet-400 px-2 py-0.5 rounded-full font-mono font-semibold">
                  {buckets.length} Buckets
                </span>
              </div>
            </div>

            {/* Inline New Category Creation Form */}
            {showNewBucketInput && (
              <form onSubmit={handleCreateBucket} className="mb-4 flex items-center gap-1.5 bg-slate-950/30 p-2 rounded-xl border border-white/3">
                <input
                  type="text"
                  value={newBucketName}
                  onChange={(e) => setNewBucketName(e.target.value)}
                  placeholder="Category name..."
                  disabled={creatingBucket}
                  className="flex-1 bg-slate-950/60 border border-slate-900 rounded-lg py-1.5 px-2.5 text-2xs text-slate-200 placeholder-slate-500 focus:border-violet-500 focus:outline-none transition-all glow-input"
                  autoFocus
                />
                <button
                  type="submit"
                  disabled={creatingBucket}
                  className="p-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white cursor-pointer disabled:opacity-50 active:scale-95 transition-all shrink-0"
                >
                  <Check className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowNewBucketInput(false)}
                  className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer shrink-0"
                >
                  <X className="w-3 h-3" />
                </button>
              </form>
            )}

            {/* Category Buckets Menu */}
            <div className="space-y-1.5 max-h-[50vh] overflow-y-auto pr-1">
              <button
                onClick={() => setSelectedBucketId('all')}
                className={`w-full text-left px-3.5 py-2.5 rounded-xl text-sm font-medium flex items-center justify-between cursor-pointer transition-all duration-200 ${
                  selectedBucketId === 'all'
                    ? 'bg-gradient-to-r from-violet-600/20 to-indigo-600/15 border border-violet-500/30 text-white shadow-inner shadow-violet-500/5'
                    : 'bg-slate-950/20 border border-transparent hover:bg-slate-900/45 text-slate-400 hover:text-slate-200'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Globe className="w-4 h-4 text-violet-400" />
                  <span>All Bookmarks</span>
                </div>
                <span className="text-xs opacity-60 font-mono">
                  {bookmarks.length}
                </span>
              </button>

              {buckets.map((bucket) => {
                const isSelected = selectedBucketId === bucket.id;
                const isGeneral = bucket.name.toLowerCase() === 'general';
                return (
                  <div
                    key={bucket.id}
                    onClick={() => setSelectedBucketId(bucket.id)}
                    className={`w-full text-left px-3.5 py-2.5 rounded-xl text-sm font-medium flex items-center justify-between cursor-pointer transition-all duration-200 group/bucket ${
                      isSelected
                        ? 'bg-gradient-to-r from-violet-600/20 to-indigo-600/15 border border-violet-500/30 text-white shadow-inner shadow-violet-500/5'
                        : 'bg-slate-950/20 border border-transparent hover:bg-slate-900/45 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 truncate">
                      <Tag className="w-4 h-4 text-cyan-400 shrink-0" />
                      <span className="truncate">#{bucket.name}</span>
                    </div>
                    
                    {/* Hover-to-Delete Interaction */}
                    <div className="flex items-center gap-1.5 shrink-0">
                      {bucket.itemCount !== undefined && (
                        <span className={`text-xs opacity-60 font-mono ${!isGeneral ? 'group-hover/bucket:hidden' : ''}`}>
                          {bucket.itemCount}
                        </span>
                      )}
                      {!isGeneral && (
                        <button
                          onClick={(e) => handleDeleteBucket(bucket.id, bucket.name, e)}
                          className="hidden group-hover/bucket:flex p-1 rounded hover:bg-red-950/40 text-slate-500 hover:text-red-400 cursor-pointer transition-colors"
                          title="Delete category"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}

              {buckets.length === 0 && (
                <div className="text-center py-6 text-xs text-slate-500 italic">
                  No buckets found. Ingest links via Telegram to generate them!
                </div>
              )}
            </div>
          </div>
        </aside>

        {/* Right Main Panel */}
        <main className="flex-1 flex flex-col gap-6 min-w-0">
          
          {/* Controls Bar: Search & Toggles */}
          <div className="glass-card rounded-2xl p-5 border border-white/5 flex flex-col gap-4">
            {/* Dual Search Input */}
            <div className="relative">
              <span className="absolute inset-y-0 left-0 flex items-center pl-4 pointer-events-none text-slate-500">
                <Search className="w-5 h-5" />
              </span>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search notes, summaries, titles, or ask a question semantically..."
                className="w-full bg-slate-950/40 border border-slate-900 rounded-xl py-3.5 pl-12 pr-4 text-sm text-slate-200 placeholder-slate-500 focus:border-violet-500 focus:ring-1 focus:ring-violet-500/20 focus:outline-none transition-all duration-200 glow-input"
              />
              {searching && (
                <span className="absolute right-4 top-1/2 -translate-y-1/2 w-5 h-5 border-2 border-violet-500/20 border-t-violet-500 rounded-full animate-spin"></span>
              )}
            </div>

            {/* Search Type Toggles */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-slate-500 uppercase tracking-widest flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-violet-400" />
                  Search Mode
                </span>
                
                <div className="inline-flex rounded-lg p-0.5 bg-slate-950/60 border border-slate-900">
                  {(['hybrid', 'semantic', 'keyword'] as const).map((type) => {
                    const isActive = searchType === type;
                    return (
                      <button
                        key={type}
                        onClick={() => setSearchType(type)}
                        className={`px-3 py-1 rounded-md text-xs font-semibold capitalize cursor-pointer transition-all duration-150 ${
                          isActive
                            ? 'bg-violet-600 text-white shadow-sm'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {type}
                      </button>
                    );
                  })}
                </div>
              </div>

              {queryHasText() && (
                <div className="text-2xs font-semibold text-violet-400 animate-pulse bg-violet-950/25 border border-violet-500/10 px-2.5 py-1 rounded-full">
                  ⚡ Showing matches for "{searchQuery}"
                </div>
              )}
            </div>
          </div>

          {/* Bookmarks Grid / List */}
          {loading ? (
            <div className="flex-1 flex flex-col items-center justify-center py-24 gap-4 text-slate-500">
              <div className="w-10 h-10 border-3 border-violet-500/15 border-t-violet-500 rounded-full animate-spin"></div>
              <p className="text-sm font-medium animate-pulse">Accessing your brain library...</p>
            </div>
          ) : bookmarks.length === 0 ? (
            <div className="flex-1 glass-card rounded-2xl border border-white/5 py-20 px-6 flex flex-col items-center justify-center text-center">
              <div className="w-16 h-16 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-center text-slate-600 mb-4 shadow-inner">
                <BookOpen className="w-8 h-8 text-slate-500" />
              </div>
              <h3 className="text-lg font-bold text-slate-300">Your Brain is Empty</h3>
              <p className="text-sm text-slate-500 mt-2 max-w-sm leading-relaxed">
                No items match your current selection. Share a link from YouTube, Reddit, X, or Instagram to your Telegram bot to automatically archive content!
              </p>
            </div>
          ) : (
            /* Card Grid */
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {bookmarks.map((bookmark) => {
                const dateSaved = new Date(bookmark.created_at).toLocaleDateString(undefined, {
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric'
                });

                return (
                  <div
                    key={bookmark.id}
                    onClick={() => handleOpenEditModal(bookmark)}
                    className="glass-card rounded-2xl border border-white/3 flex flex-col justify-between p-5 cursor-pointer relative overflow-hidden group min-h-[220px]"
                  >
                    {/* Glowing Accent Ring */}
                    <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-violet-600/0 to-transparent group-hover:via-violet-600/30 transition-all duration-300"></div>
                    
                    <div>
                      {/* Card Header: Badge, Match Similarity, Action buttons */}
                      <div className="flex items-center justify-between mb-3.5">
                        <span className={`text-2xs font-semibold px-2 py-0.5 rounded-full uppercase tracking-wider flex items-center gap-1 ${getPlatformBadgeClass(bookmark.platform)}`}>
                          <span>{getPlatformIcon(bookmark.platform)}</span>
                          <span>{bookmark.platform}</span>
                        </span>

                        {/* Semantic Match Percentage */}
                        {bookmark.similarity !== undefined && bookmark.similarity > 0.4 && (
                          <span className="text-2xs font-mono font-bold text-cyan-400 bg-cyan-950/20 border border-cyan-500/10 px-2 py-0.5 rounded-full flex items-center gap-1">
                            <Sparkles className="w-3 h-3" />
                            {Math.round(bookmark.similarity * 100)}% Match
                          </span>
                        )}

                        {/* Action Tools */}
                        <div className="flex items-center gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                          <button
                            onClick={(e) => { e.stopPropagation(); handleOpenEditModal(bookmark); }}
                            className="p-1.5 rounded-lg bg-slate-900/80 hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-slate-200 cursor-pointer"
                            title="Edit summary & bucket"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={(e) => handleDeleteBookmark(bookmark.id, e)}
                            className="p-1.5 rounded-lg bg-red-950/40 hover:bg-red-900/50 border border-red-500/10 text-red-400 hover:text-red-300 cursor-pointer"
                            title="Delete Bookmark"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Card Body */}
                      <h3 className="text-base font-bold text-slate-100 group-hover:text-violet-400 leading-snug line-clamp-2 transition-colors duration-200">
                        {bookmark.title}
                      </h3>

                      <p className="text-xs text-slate-400 mt-2.5 leading-relaxed line-clamp-4">
                        {bookmark.user_notes || '[No summary generated. Click to add notes.]'}
                      </p>
                    </div>

                    {/* Card Footer */}
                    <div className="mt-4 pt-3 border-t border-white/3 flex items-center justify-between text-2xs text-slate-500">
                      <div className="flex items-center gap-1 text-slate-400">
                        <Tag className="w-3 h-3 text-cyan-500" />
                        <span className="truncate max-w-[120px]">#{bookmark.bucketName}</span>
                      </div>
                      
                      <div className="flex items-center gap-1">
                        <Calendar className="w-3 h-3" />
                        <span>{dateSaved}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </main>
      </div>

      {/* Reader & Editor Detail Modal */}
      {activeModalBookmark && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md">
          <div className="w-full max-w-3xl glass-panel rounded-2xl overflow-hidden border border-white/10 shadow-2xl flex flex-col max-h-[85vh] bg-[#0c1122]">
            
            {/* Modal Header */}
            <div className="p-5 border-b border-white/5 flex items-center justify-between bg-slate-950/40">
              <div className="flex items-center gap-3">
                <span className={`text-xs font-semibold px-2.5 py-1 rounded-full uppercase tracking-wider ${getPlatformBadgeClass(activeModalBookmark.platform)}`}>
                  {getPlatformIcon(activeModalBookmark.platform)} {activeModalBookmark.platform}
                </span>
                
                <a
                  href={activeModalBookmark.source_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-slate-400 hover:text-violet-400 flex items-center gap-1 transition-colors font-semibold"
                >
                  Original Link
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>

              <button
                onClick={() => setActiveModalBookmark(null)}
                className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-white cursor-pointer transition-colors"
              >
                <X className="w-4.5 h-4.5" />
              </button>
            </div>

            {/* Modal Content - Split View (Details / Raw Content) */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              <div>
                <h2 className="text-xl md:text-2xl font-extrabold text-slate-100 leading-tight">
                  {activeModalBookmark.title}
                </h2>
                <div className="flex items-center gap-4 mt-2 text-xs text-slate-500">
                  <span className="flex items-center gap-1"><Tag className="w-3.5 h-3.5" /> #{activeModalBookmark.bucketName}</span>
                  <span className="flex items-center gap-1"><Calendar className="w-3.5 h-3.5" /> Saved: {new Date(activeModalBookmark.created_at).toLocaleDateString()}</span>
                </div>
              </div>

              <hr className="border-white/5" />

              {/* Editor Fields */}
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row gap-4">
                  {/* Category Dropdown Selector */}
                  <div className="flex-1">
                    <label className="block text-2xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                      Assign Category (Bucket)
                    </label>
                    <div className="relative">
                      <select
                        value={editedBucketId}
                        onChange={(e) => setEditedBucketId(e.target.value)}
                        className="w-full bg-slate-900/60 border border-slate-800 rounded-xl py-2.5 px-3 text-xs text-slate-300 focus:border-violet-500 focus:outline-none transition-all cursor-pointer"
                      >
                        <option value="null">Uncategorized</option>
                        {buckets.map((b) => (
                          <option key={b.id} value={b.id}>#{b.name}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Empty Spacer */}
                  <div className="flex-1"></div>
                </div>

                {/* AI Summary / Notes Textarea */}
                <div>
                  <label className="block text-2xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                    AI Summary / Personal Notes
                  </label>
                  <textarea
                    rows={4}
                    value={editedNotes}
                    onChange={(e) => setEditedNotes(e.target.value)}
                    placeholder="Provide notes or let the AI summary stay..."
                    className="w-full bg-slate-900/60 border border-slate-800 rounded-xl p-3.5 text-xs text-slate-300 focus:border-violet-500 focus:outline-none transition-all glow-input leading-relaxed"
                  />
                </div>
              </div>

              <hr className="border-white/5" />

              {/* Full Extracted Article Reader */}
              <div>
                <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
                  <BookOpen className="w-4 h-4 text-violet-400" />
                  Full Extracted Text Ledger
                </h3>
                <div className="w-full bg-slate-950/60 border border-slate-900 rounded-xl p-4 max-h-[300px] overflow-y-auto text-xs text-slate-300 leading-relaxed whitespace-pre-wrap font-mono">
                  {activeModalBookmark.extracted_text || '[No article text extracted]'}
                </div>
              </div>
            </div>

            {/* Modal Footer Controls */}
            <div className="p-4 border-t border-white/5 flex items-center justify-end gap-3 bg-slate-950/40">
              <button
                onClick={() => setActiveModalBookmark(null)}
                disabled={savingChanges}
                className="bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-slate-200 border border-slate-800 text-xs font-semibold px-4 py-2 rounded-xl transition-all cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              
              <button
                onClick={handleSaveChanges}
                disabled={savingChanges}
                className="bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white font-semibold text-xs px-4 py-2 rounded-xl flex items-center gap-1.5 shadow-md border border-violet-500/25 transition-all cursor-pointer disabled:opacity-50 active:scale-[0.98]"
              >
                {savingChanges ? (
                  <span className="w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin"></span>
                ) : (
                  <>
                    <Check className="w-4 h-4" />
                    Save Changes
                  </>
                )}
              </button>
            </div>

          </div>
        </div>
      )}
      
    </div>
  );
}
