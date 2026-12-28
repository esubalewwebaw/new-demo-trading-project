'use client';

import React, { useState, useEffect, useRef } from 'react';
import { MessageSquare, Send, User, RefreshCw, Trash2, Search } from 'lucide-react';

interface UserWithBalance {
  id: string;
  email: string;
  full_name: string;
  balance?: number;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'admin';
  content: string;
  created_at: string;
}

export default function AdminMessagesPage() {
  const [users, setUsers] = useState<UserWithBalance[]>([]);
  const [selectedUser, setSelectedUser] = useState<UserWithBalance | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [messageInput, setMessageInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Fetch all users on mount
  useEffect(() => {
    fetchUsers();
  }, []);

  // Auto-scroll to bottom
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const fetchUsers = async () => {
    setIsLoading(true);
    try {
      // Use the same endpoint as admin users page
      const response = await fetch('/api/admin/users');
      if (response.ok) {
        const data = await response.json();
        // Map the response to our expected format
        const mappedUsers = (Array.isArray(data) ? data : []).map((u: { id: string; email: string; liveBalance?: number }) => ({
          id: u.id,
          email: u.email || '',
          full_name: '',
          balance: u.liveBalance || 0,
        }));
        setUsers(mappedUsers);
      }
    } catch (error) {
      console.error('[v0] Error fetching users:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const fetchMessages = async (userId: string) => {
    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'get_thread',
          userId,
        }),
      });
      if (response.ok) {
        const data = await response.json();
        setMessages(data.messages || []);
      }
    } catch (error) {
      console.error('[v0] Error fetching messages:', error);
    }
  };

  const handleSelectUser = async (user: UserWithBalance) => {
    setSelectedUser(user);
    setMessages([]);
    await fetchMessages(user.id);
  };

  const handleSendMessage = async () => {
    if (!messageInput.trim() || !selectedUser) return;

    const messageToSend = messageInput.trim();
    
    try {
      console.log('[v0] Sending message to user:', selectedUser.id, selectedUser.email);
      
      // First ensure a thread exists for this user
      const ensureResponse = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'start_admin_thread',
          userId: selectedUser.id,
          userName: selectedUser.full_name || 'User',
          userEmail: selectedUser.email,
        }),
      });

      const ensureData = await ensureResponse.json();
      console.log('[v0] Thread ensure result:', ensureData);

      if (!ensureResponse.ok) {
        console.error('[v0] Failed to ensure thread:', ensureData);
        alert('Failed to create message thread. Please try again.');
        return;
      }

      // Send the admin message
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'admin_reply',
          userId: selectedUser.id,
          message: messageToSend,
        }),
      });

      const responseData = await response.json();
      console.log('[v0] Admin reply result:', responseData);

      if (response.ok) {
        // Add message to local state immediately
        const newMsg: ChatMessage = {
          id: `temp_${Date.now()}`,
          role: 'admin',
          content: messageToSend,
          created_at: new Date().toISOString(),
        };
        setMessages(prev => [...prev, newMsg]);
        setMessageInput('');

        // Refresh messages after a short delay
        setTimeout(() => fetchMessages(selectedUser.id), 500);
      } else {
        console.error('[v0] Failed to send message:', responseData);
        alert('Failed to send message: ' + (responseData.error || 'Unknown error'));
      }
    } catch (error) {
      console.error('[v0] Error sending message:', error);
      alert('Network error. Please try again.');
    }
  };

  const handleDeleteMessage = async (messageId: string) => {
    if (!confirm('Delete this message?')) return;

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'delete_message',
          messageId,
        }),
      });

      if (response.ok) {
        setMessages(prev => prev.filter(m => m.id !== messageId));
      }
    } catch (error) {
      console.error('[v0] Error deleting message:', error);
    }
  };

  const filteredUsers = users.filter(user =>
    user.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
    (user.full_name || '').toLowerCase().includes(searchTerm.toLowerCase())
  );

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
    }).format(amount);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-3xl font-bold text-foreground">Messages</h1>
        <p className="text-muted-foreground mt-1">
          Send messages to users - they&apos;ll see them in their notification bell and chat
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 h-[calc(100vh-220px)]">
        {/* Users List */}
        <div className="bg-card border border-border rounded-xl overflow-hidden flex flex-col">
          <div className="p-4 border-b border-border">
            <h2 className="font-semibold text-foreground mb-3">Users ({filteredUsers.length})</h2>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <input
                type="text"
                placeholder="Search users..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-10 pr-4 py-2 bg-background border border-border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
          </div>
          
          <div className="flex-1 overflow-y-auto">
            {isLoading ? (
              <div className="p-4 text-center text-muted-foreground">Loading users...</div>
            ) : filteredUsers.length === 0 ? (
              <div className="p-4 text-center text-muted-foreground">No users found</div>
            ) : (
              <div className="divide-y divide-border">
                {filteredUsers.map((user) => (
                  <button
                    key={user.id}
                    onClick={() => handleSelectUser(user)}
                    className={`w-full text-left p-4 hover:bg-muted transition-colors flex items-center gap-3 ${
                      selectedUser?.id === user.id ? 'bg-primary/10 border-l-4 border-l-primary' : ''
                    }`}
                  >
                    <div className="w-10 h-10 rounded-full bg-primary/20 flex items-center justify-center flex-shrink-0">
                      <User className="w-5 h-5 text-primary" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-foreground truncate">{user.email}</p>
                      <p className="text-sm text-muted-foreground">
                        Balance: {formatCurrency(user.balance || 0)}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Messages Area */}
        <div className="lg:col-span-2 bg-card border border-border rounded-xl overflow-hidden flex flex-col">
          {selectedUser ? (
            <>
              {/* Selected User Header */}
              <div className="p-4 border-b border-border bg-muted/50 flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-primary/20 flex items-center justify-center">
                  <User className="w-5 h-5 text-primary" />
                </div>
                <div>
                  <h3 className="font-semibold text-foreground">{selectedUser.email}</h3>
                  <p className="text-sm text-muted-foreground">User</p>
                </div>
              </div>

              {/* Messages */}
              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                {messages.length === 0 ? (
                  <div className="text-center text-muted-foreground py-8">
                    <MessageSquare className="w-12 h-12 mx-auto mb-2 opacity-50" />
                    <p>No messages yet. Send a message to this user.</p>
                  </div>
                ) : (
                  messages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`flex ${msg.role === 'admin' ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`relative max-w-md rounded-xl px-4 py-3 group ${
                          msg.role === 'admin'
                            ? 'bg-primary text-primary-foreground'
                            : 'bg-muted text-foreground'
                        }`}
                      >
                        <p className="break-words">{msg.content}</p>
                        <p className={`text-xs mt-1 ${
                          msg.role === 'admin' ? 'text-primary-foreground/70' : 'text-muted-foreground'
                        }`}>
                          {new Date(msg.created_at).toLocaleString()}
                        </p>
                        {msg.role === 'admin' && !msg.id.startsWith('temp_') && (
                          <button
                            onClick={() => handleDeleteMessage(msg.id)}
                            className="absolute -right-2 -top-2 w-6 h-6 bg-destructive text-destructive-foreground rounded-full items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity hidden group-hover:flex"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Message Input */}
              <div className="p-4 border-t border-border">
                <div className="flex gap-3">
                  <input
                    type="text"
                    value={messageInput}
                    onChange={(e) => setMessageInput(e.target.value)}
                    onKeyPress={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleSendMessage();
                      }
                    }}
                    placeholder="Type your message..."
                    className="flex-1 px-4 py-3 bg-background border border-border rounded-xl focus:outline-none focus:ring-2 focus:ring-primary"
                  />
                  <button
                    onClick={handleSendMessage}
                    disabled={!messageInput.trim()}
                    className="px-6 py-3 bg-primary text-primary-foreground rounded-xl hover:bg-primary/90 disabled:opacity-50 transition-colors flex items-center gap-2"
                  >
                    <Send className="w-5 h-5" />
                  </button>
                </div>
                <p className="text-xs text-muted-foreground mt-2">
                  Message will appear in user&apos;s notifications and chat
                </p>
              </div>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center">
              <div className="text-center">
                <MessageSquare className="w-16 h-16 text-muted-foreground mb-4 mx-auto opacity-50" />
                <h3 className="text-lg font-semibold text-foreground mb-2">Select a User</h3>
                <p className="text-muted-foreground">Choose a user from the list to send messages</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
