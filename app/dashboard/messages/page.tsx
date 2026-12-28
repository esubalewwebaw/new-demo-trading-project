'use client';

import React, { useState, useEffect } from 'react';
import { Bell, MessageSquare, Check, RefreshCw } from 'lucide-react';
import { getCurrentSession } from '@/lib/session';

interface Message {
  id: string;
  role: 'user' | 'admin';
  content: string;
  created_at: string;
  is_read?: boolean;
}

export default function MessagesPage() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);

  useEffect(() => {
    const initAndFetch = async () => {
      try {
        const session = await getCurrentSession();
        if (session?.user?.id) {
          setUserId(session.user.id);
          await fetchMessages(session.user.id);
        } else {
          // Try localStorage fallback
          const authRaw = localStorage.getItem('bittrading_auth');
          if (authRaw) {
            const auth = JSON.parse(authRaw);
            if (auth.userId) {
              setUserId(auth.userId);
              await fetchMessages(auth.userId);
            }
          }
        }
      } catch (error) {
        console.error('[v0] Error initializing messages:', error);
      } finally {
        setLoading(false);
      }
    };

    initAndFetch();
  }, []);

  const fetchMessages = async (uid: string) => {
    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'get_thread',
          userId: uid,
        }),
      });
      
      if (response.ok) {
        const data = await response.json();
        // Only show admin messages (notifications from support)
        const adminMessages = (data.messages || []).filter(
          (m: Message) => m.role === 'admin'
        );
        setMessages(adminMessages);
      }
    } catch (error) {
      console.error('[v0] Error fetching messages:', error);
    }
  };

  const handleRefresh = async () => {
    if (userId) {
      setLoading(true);
      await fetchMessages(userId);
      setLoading(false);
    }
  };

  const formatTimeAgo = (dateStr: string) => {
    const date = new Date(dateStr);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMins / 60);
    const diffDays = Math.floor(diffHours / 24);

    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    if (diffDays < 7) return `${diffDays}d ago`;
    return date.toLocaleDateString();
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Bell className="w-8 h-8 text-primary" />
          <div>
            <h1 className="text-3xl font-bold text-foreground">Messages</h1>
            <p className="text-muted-foreground">Updates and messages from Support Team</p>
          </div>
        </div>
        <button
          onClick={handleRefresh}
          disabled={loading}
          className="flex items-center gap-2 px-4 py-2 bg-primary/10 text-primary rounded-lg hover:bg-primary/20 transition-colors disabled:opacity-50"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Messages List */}
      <div className="bg-card border border-border rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-center">
            <div className="inline-block animate-spin mb-3">
              <RefreshCw className="w-8 h-8 text-primary" />
            </div>
            <p className="text-muted-foreground">Loading messages...</p>
          </div>
        ) : messages.length === 0 ? (
          <div className="p-8 text-center">
            <MessageSquare className="w-16 h-16 text-muted-foreground mx-auto mb-4 opacity-50" />
            <h3 className="text-lg font-semibold text-foreground mb-2">No Messages Yet</h3>
            <p className="text-muted-foreground">
              You&apos;ll receive messages from our support team here
            </p>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className="p-5 hover:bg-muted/50 transition-colors flex items-start gap-4"
              >
                <div className="w-10 h-10 rounded-full bg-primary/20 flex items-center justify-center flex-shrink-0">
                  <MessageSquare className="w-5 h-5 text-primary" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="font-semibold text-foreground">Support Team</span>
                    <span className="text-xs text-muted-foreground">{formatTimeAgo(msg.created_at)}</span>
                  </div>
                  <p className="text-foreground">{msg.content}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
