'use client';

import React from "react"

import { useState, useEffect, useRef } from 'react';
import { MessageSquare, Send, User, RefreshCw, Trash2 } from 'lucide-react';

interface ChatMessage {
  id?: string;
  thread_id?: string;
  role: 'user' | 'support' | 'admin';
  content: string;
  imageData?: string;
  created_at?: string;
  timestamp?: string;
  is_read?: boolean;
}

interface ChatThread {
  id?: string;
  user_id: string;
  user_name: string;
  user_email: string;
  last_message: string;
  last_timestamp: string;
  unread_count: number;
  messages?: ChatMessage[];
}

export default function AdminChatPage() {
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [selectedThread, setSelectedThread] = useState<string | null>(null);
  const [replyInput, setReplyInput] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const threadsLoadedRef = useRef(false);

  // Load threads once on mount
  useEffect(() => {
    if (threadsLoadedRef.current) return;
    threadsLoadedRef.current = true;
    
    const loadInitialThreads = async () => {
      setIsLoading(true);
      try {
        const response = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'get_threads' }),
        });
        if (response.ok) {
          const data = await response.json();
          setThreads(data.threads || []);
        } else {
          console.error('[v0] Failed to load threads - status:', response.status);
        }
      } catch (error) {
        console.error('[v0] Failed to load threads:', error);
      } finally {
        setIsLoading(false);
      }
    };

    loadInitialThreads();
  }, []);

  // Periodic sync every 10 seconds
  useEffect(() => {
    const syncInterval = setInterval(async () => {
      try {
        const response = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'get_threads' }),
        });
        if (response.ok) {
          const data = await response.json();
          const newThreads = data.threads || [];
          setThreads(newThreads);
        }
      } catch (error) {
        console.error('[v0] Sync error:', error);
      }
    }, 10000);

    return () => clearInterval(syncInterval);
  }, []);

  // Refresh messages for selected thread every 3 seconds
  useEffect(() => {
    if (!selectedThread) return;

    const messageRefreshInterval = setInterval(async () => {
      try {
        const response = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'get_thread',
            userId: selectedThread,
          }),
        });
        if (response.ok) {
          const data = await response.json();
          const apiMessages = data.messages || [];
          
          // Update messages from API - this ensures we always have the latest
          setMessages(apiMessages);
        }
      } catch (error) {
        console.error('[v0] Message refresh error:', error);
      }
    }, 3000);

    return () => clearInterval(messageRefreshInterval);
  }, [selectedThread]);

  // Auto-scroll to bottom
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const refresh = async () => {
    setIsLoading(true);
    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'get_threads' }),
      });
      if (response.ok) {
        const data = await response.json();
        setThreads(data.threads || []);
      }
    } catch (error) {
      console.error('[v0] Refresh failed:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSelectThread = async (userId: string) => {
    setSelectedThread(userId);
    setMessages([]);
    
    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'get_thread',
          userId,
        }),
      });
      if (!response.ok) return;
      const data = await response.json();
      const apiMessages = data.messages || [];
      setMessages(apiMessages);
    } catch (error) {
      console.error('[v0] Error fetching thread:', error);
    }
  };

  const handleSendReply = async () => {
    if (!replyInput.trim() || !selectedThread) return;
    
    try {
      const threadData = threads.find(t => t.user_id === selectedThread);
      if (!threadData) return;

      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'admin_reply',
          userId: selectedThread,
          message: replyInput.trim(),
        }),
      });

      if (response.ok) {
        const adminMsg: ChatMessage = {
          id: `temp_admin_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
          role: 'admin',
          content: replyInput.trim(),
          created_at: new Date().toISOString(),
        };
        
        setMessages(prev => [...prev, adminMsg]);
        setReplyInput('');
        
        setTimeout(() => refresh(), 500);
      }
    } catch (error) {
      console.error('[v0] Error sending reply:', error);
    }
  };

  const handleDeleteThread = async (userId: string) => {
    if (!confirm('Are you sure you want to delete this conversation?')) return;
    
    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'delete_thread',
          userId,
        }),
      });
      if (response.ok) {
        setThreads(prevThreads => prevThreads.filter(t => t.user_id !== userId));
        if (selectedThread === userId) {
          setSelectedThread(null);
          setMessages([]);
        }
      }
    } catch (error) {
      console.error('[v0] Error deleting thread:', error);
    }
  };

  return (
    <div className="flex h-screen bg-background">
      {/* Sidebar */}
      <div className="w-64 border-r border-border bg-muted/50 flex flex-col">
        {/* Header */}
        <div className="p-4 border-b border-border">
          <div className="flex items-center gap-2 mb-4">
            <MessageSquare className="w-5 h-5 text-primary" />
            <h1 className="font-bold text-lg">Live Chat</h1>
          </div>
          <p className="text-xs text-muted-foreground">
            {threads.length} conversation{threads.length !== 1 ? 's' : ''} | {threads.reduce((sum, t) => sum + (t.unread_count || 0), 0)} unread
          </p>
        </div>

        {/* Conversations List */}
        <div className="flex-1 overflow-y-auto">
          <div className="p-2">
            <h2 className="text-xs font-semibold uppercase text-muted-foreground mb-2 px-2">Conversations</h2>
            {threads.map((thread) => (
              <button
                key={thread.user_id}
                onClick={() => handleSelectThread(thread.user_id)}
                className={`w-full text-left p-3 rounded-lg mb-1 transition-colors ${
                  selectedThread === thread.user_id
                    ? 'bg-primary/10 border-l-2 border-l-primary'
                    : 'hover:bg-accent/10'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-sm truncate">{thread.user_name}</p>
                    <p className="text-xs text-muted-foreground truncate">{thread.last_message}</p>
                    <p className="text-xs text-muted-foreground mt-1">{thread.last_timestamp}</p>
                  </div>
                  {thread.unread_count > 0 && (
                    <div className="bg-destructive text-destructive-foreground text-xs font-bold w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0">
                      {thread.unread_count}
                    </div>
                  )}
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Refresh Button */}
        <div className="p-4 border-t border-border">
          <button
            onClick={refresh}
            disabled={isLoading}
            className="w-full flex items-center justify-center gap-2 px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 disabled:opacity-50"
          >
            <RefreshCw className="w-4 h-4" />
            Refresh
          </button>
        </div>
      </div>

      {/* Main Chat Area */}
      <div className="flex-1 flex flex-col">
        {selectedThread ? (
          <>
            {/* Header */}
            <div className="p-4 border-b border-border bg-muted/50 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-accent/20 flex items-center justify-center">
                  <User className="w-5 h-5 text-accent" />
                </div>
                <div>
                  <h2 className="font-semibold">
                    {threads.find(t => t.user_id === selectedThread)?.user_name || 'User'}
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    {threads.find(t => t.user_id === selectedThread)?.user_email}
                  </p>
                </div>
              </div>
              <button
                onClick={() => handleDeleteThread(selectedThread)}
                className="p-2 hover:bg-destructive/10 text-destructive rounded-lg transition-colors"
                title="Delete conversation"
              >
                <Trash2 className="w-5 h-5" />
              </button>
            </div>

            {/* Messages */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${msg.role === 'admin' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-md rounded-xl px-4 py-2 ${
                      msg.role === 'user'
                        ? 'bg-muted text-foreground'
                        : 'bg-primary text-primary-foreground'
                    }`}
                  >
                    {msg.role === 'admin' && (
                      <p className="text-xs font-bold mb-1 opacity-80">ADMIN</p>
                    )}
                    
                    {/* Image Display */}
                    {msg.imageData && (
                      <img
                        src={msg.imageData}
                        alt="Shared image"
                        className="max-w-sm rounded-lg mb-2 cursor-pointer"
                        onClick={() => window.open(msg.imageData, '_blank')}
                      />
                    )}
                    
                    {/* Text Content */}
                    {msg.content && msg.content !== '[Image shared]' && (
                      <p className="break-words">{msg.content}</p>
                    )}
                    
                    <p className={`text-xs mt-1 ${
                      msg.role === 'user' ? 'text-muted-foreground' : 'text-primary-foreground/70'
                    }`}>
                      {msg.created_at && new Date(msg.created_at).toLocaleTimeString()}
                    </p>
                  </div>
                </div>
              ))}
              <div ref={messagesEndRef} />
            </div>

            {/* Input */}
            <div className="p-4 border-t border-border">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={replyInput}
                  onChange={(e) => setReplyInput(e.target.value)}
                  onKeyPress={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSendReply();
                    }
                  }}
                  placeholder="Type admin reply..."
                  className="flex-1 px-3 py-2 border border-input rounded-lg bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                />
                <button
                  onClick={handleSendReply}
                  disabled={!replyInput.trim()}
                  className="px-4 py-2 bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 disabled:opacity-50 flex items-center gap-2"
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center">
            <div className="text-center">
              <MessageSquare className="w-12 h-12 text-muted-foreground mb-2 mx-auto" />
              <p className="text-muted-foreground">Select a conversation to start chatting</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
