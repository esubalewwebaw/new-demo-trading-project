import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

// Fallback in-memory store
const inMemoryThreads = new Map<string, {
  id: string;
  user_id: string;
  user_name: string;
  user_email: string;
  created_at: string;
  messages: Array<{
    id: string;
    role: 'user' | 'support' | 'admin';
    content: string;
    image_url?: string;
    created_at: string;
  }>;
}>();

const supabase = supabaseUrl && supabaseServiceKey 
  ? createClient(supabaseUrl, supabaseServiceKey)
  : null;

interface ChatRequestBody {
  message: string;
  imageData?: string;
  userId?: string;
  userName?: string;
  userEmail?: string;
  action?: 'send' | 'get_thread' | 'admin_reply' | 'get_threads' | 'delete_thread' | 'delete_message' | 'get_all_users' | 'start_admin_thread';
  targetUserId?: string;
  threadId?: string;
  messageId?: string;
}

function getAutoResponse(message: string): string {
  const lower = message.toLowerCase();

  if (lower.includes("deposit") || lower.includes("fund")) {
    return "To make a deposit, go to your Dashboard > Home and click the 'Deposit' button. We accept bank transfers, credit cards, and crypto deposits. Minimum deposit is $100 USD. If you're having issues with a deposit, please provide your transaction ID and we'll look into it right away.";
  }
  if (lower.includes("withdraw")) {
    return "Withdrawals are processed within 24-48 hours. Go to Dashboard > Home > Withdraw to initiate. Make sure you've verified your identity first. Bank transfers may take 3-5 business days.";
  }
  if (lower.includes("trade") || lower.includes("trading")) {
    return "Our trading platform supports 30-second, 60-second, and 90-second binary options. Navigate to the Trade section, select your market (Crypto, Forex, or Gold), choose your duration and amount, then predict whether the price will go UP or DOWN. You can practice with our Demo account that comes with $10,000!";
  }
  if (lower.includes("demo")) {
    return "The demo account comes pre-loaded with $10,000 virtual funds. Use the credentials shown on the login page or switch to Demo mode on the trade page. You can reset your demo balance anytime.";
  }
  if (lower.includes("password") || lower.includes("forgot")) {
    return "To reset your password, go to the Sign In page and click 'Forgot your password?'. Enter your registered email and we'll send you reset instructions.";
  }
  if (lower.includes("fee") || lower.includes("commission")) {
    return "Our trading platform charges zero commission on trades. The payout rate is 85% on winning trades. There are no hidden fees for deposits or withdrawals.";
  }
  if (lower.includes("verify") || lower.includes("verification") || lower.includes("kyc")) {
    return "Account verification (KYC) is required for withdrawals above $1,000. You'll need a government-issued ID and proof of address. Go to Settings > Verification to start.";
  }
  if (lower.includes("secure") || lower.includes("security") || lower.includes("safe")) {
    return "Your security is our top priority. We use 256-bit SSL encryption, two-factor authentication, and cold storage for crypto assets.";
  }
  if (lower.includes("hello") || lower.includes("hi") || lower.includes("hey")) {
    return "Hello! Welcome to Bit Trading support. I'm here to help you 24/7. Ask me about trading, deposits, withdrawals, or anything else. A support agent may also join this chat shortly.";
  }
  if (lower.includes("thank")) {
    return "You're welcome! If you need anything else, don't hesitate to ask. Happy trading!";
  }
  if (lower.includes("help")) {
    return "I can help with: trading questions, deposits & withdrawals, account settings, security, demo accounts, and technical issues. What would you like to know?";
  }
  if (lower.includes("account") || lower.includes("balance")) {
    return "You can view your account balance on the Dashboard Home page. For live account funding, use Deposit. Your demo account has $10,000 for practice.";
  }

  return "Thank you for your message. Our support team has been notified and will reply shortly. In the meantime, try asking about: deposits, withdrawals, trading, demo accounts, fees, or security.";
}

async function trySupabaseOperation(operation: () => Promise<any>): Promise<{ success: boolean; data?: any; error?: string }> {
  if (!supabase) {
    return { success: false, error: "Supabase not configured" };
  }
  
  try {
    const result = await operation();
    if (result.error) {
      console.error('[v0] Supabase error:', result.error);
      return { success: false, error: result.error.message };
    }
    return { success: true, data: result.data };
  } catch (error: any) {
    console.error('[v0] Supabase operation failed:', error.message);
    return { success: false, error: error.message };
  }
}

export async function POST(request: Request) {
  try {
    const body: ChatRequestBody = await request.json();
    const { message, imageData, action = 'send', userId, userName, userEmail } = body;

    console.log('[v0] Chat API action:', action, 'userId:', userId);

    if (action === 'send') {
      if (!message || typeof message !== "string") {
        return NextResponse.json({ error: "Message is required" }, { status: 400 });
      }
      if (!userId) {
        return NextResponse.json({ error: "userId is required" }, { status: 400 });
      }

      console.log('[v0] User message received from:', userId, 'Message:', message.substring(0, 50));

      // Try Supabase first, fall back to in-memory
      let useSupabase = false;
      let thread: any = null;

      // Try Supabase
      if (supabase) {
        const threadResult = await trySupabaseOperation(() =>
          supabase.from('chat_threads').select('*').eq('user_id', userId).single()
        );

        if (threadResult.success && threadResult.data) {
          thread = threadResult.data;
          useSupabase = true;
          console.log('[v0] Found existing Supabase thread:', thread.id);
        } else if (threadResult.success || (threadResult.error && !threadResult.error.includes('no rows'))) {
          // Only try to create if we didn't get a "no rows" error
          console.log('[v0] No thread found, creating new one...');
          const createResult = await trySupabaseOperation(() =>
            supabase.from('chat_threads').insert({
              user_id: userId,
              user_name: userName || 'User',
              user_email: userEmail || 'N/A',
            }).select().single()
          );

          if (createResult.success && createResult.data) {
            thread = createResult.data;
            useSupabase = true;
            console.log('[v0] Created Supabase thread:', thread.id);
          } else {
            console.error('[v0] Failed to create thread:', createResult.error);
          }
        }
      }

      // Fall back to in-memory if Supabase failed
      if (!thread) {
        console.log('[v0] Using in-memory storage for thread');
        thread = inMemoryThreads.get(userId);
        if (!thread) {
          thread = {
            id: `thread_${userId}`,
            user_id: userId,
            user_name: userName || 'User',
            user_email: userEmail || 'N/A',
            created_at: new Date().toISOString(),
            messages: [],
          };
          inMemoryThreads.set(userId, thread);
          console.log('[v0] Created in-memory thread');
        }
      }

      // Add user message
      if (useSupabase) {
        const insertResult = await trySupabaseOperation(() =>
          supabase.from('chat_messages').insert({
            thread_id: thread.id,
            user_id: userId,
            role: 'user',
            content: message,
            image_url: imageData || null,
          }).select()
        );

        if (!insertResult.success) {
          console.error('[v0] Failed to save message to Supabase:', insertResult.error);
        } else {
          console.log('[v0] User message saved to Supabase');
        }
      } else {
        thread.messages.push({
          id: `msg_${Date.now()}`,
          role: 'user',
          content: message,
          image_url: imageData || undefined,
          created_at: new Date().toISOString(),
        });
        console.log('[v0] User message saved to in-memory storage');
      }

      console.log('[v0] Chat message stored - waiting for admin reply');
      return NextResponse.json({ reply: null, stored: true, threadId: thread.id });
    }

    if (action === 'get_thread') {
      if (!userId) {
        return NextResponse.json({ error: "userId required" }, { status: 400 });
      }

      console.log('[v0] Fetching messages for user:', userId);

      let messages: any[] = [];
      let threadId = null;

      // First, get the thread ID from the user_id
      if (supabase) {
        const threadResult = await trySupabaseOperation(() =>
          supabase.from('chat_threads').select('id').eq('user_id', userId).single()
        );

        console.log('[v0] Thread lookup for user:', { success: threadResult.success, hasData: !!threadResult.data, error: threadResult.error });

        if (threadResult.success && threadResult.data) {
          threadId = threadResult.data.id;
        }
      }

      // If we have a thread ID, fetch messages for that thread
      if (threadId && supabase) {
        const result = await trySupabaseOperation(() =>
          supabase.from('chat_messages').select('*').eq('thread_id', threadId).order('created_at', { ascending: true })
        );

        console.log('[v0] Messages fetch result:', { success: result.success, count: result.data?.length, error: result.error });

        if (result.success && result.data) {
          // Parse messages - check for [ADMIN] prefix to determine role
          messages = result.data.map((msg: any) => {
            const isAdmin = msg.message?.startsWith('[ADMIN] ');
            return {
              id: msg.id,
              thread_id: msg.thread_id,
              role: isAdmin ? 'admin' : 'user',
              content: isAdmin ? msg.message.replace('[ADMIN] ', '') : msg.message,
              created_at: msg.created_at,
              timestamp: msg.created_at,
            };
          });
          console.log('[v0] Returning', messages.length, 'messages from Supabase');
          return NextResponse.json({ messages });
        }
      }

      // Fall back to in-memory
      console.log('[v0] Falling back to in-memory storage');
      const thread = inMemoryThreads.get(userId);
      if (thread) {
        messages = thread.messages
          .sort((a: any, b: any) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
          .map((msg: any) => ({
            id: msg.id,
            thread_id: thread.id,
            role: msg.role,
            content: msg.content,
            imageData: msg.image_url,
            created_at: msg.created_at,
            timestamp: msg.created_at,
          }));
        console.log('[v0] Returning', messages.length, 'messages from in-memory');
      } else {
        console.log('[v0] No thread found for user in either storage');
      }

      return NextResponse.json({ messages });
    }

    if (action === 'admin_reply') {
      if (!message || !userId) {
        return NextResponse.json({ error: "message and userId required" }, { status: 400 });
      }

      console.log('[v0] Admin reply received for user:', userId);

      // Try Supabase first
      if (supabase) {
        try {
          // Use maybeSingle() to avoid error when no row found
          const { data: threadData, error: threadError } = await supabase
            .from('chat_threads')
            .select('id')
            .eq('user_id', userId)
            .maybeSingle();

          console.log('[v0] Thread lookup result:', { hasData: !!threadData, error: threadError?.message });

          if (threadData) {
            // Note: chat_messages table has: id, thread_id, user_id, message, created_at
            // We prefix admin messages with [ADMIN] to distinguish them
            const { error: insertError } = await supabase
              .from('chat_messages')
              .insert({
                thread_id: threadData.id,
                user_id: userId,
                message: `[ADMIN] ${message}`,
              });

            if (insertError) {
              console.error('[v0] Admin reply failed to save:', insertError);
              return NextResponse.json({ error: insertError.message }, { status: 400 });
            }

            console.log('[v0] Admin reply saved to Supabase successfully');
            return NextResponse.json({ success: true, saved: 'supabase' });
          } else {
            console.log('[v0] Thread not found in Supabase, falling back to in-memory');
          }
        } catch (error) {
          console.error('[v0] Supabase error in admin_reply:', error);
        }
      }

      // Fall back to in-memory
      console.log('[v0] Using in-memory storage for admin reply');
      const thread = inMemoryThreads.get(userId);
      if (thread) {
        thread.messages.push({
          id: `admin_${Date.now()}`,
          role: 'admin',
          content: message,
          image_url: imageData || undefined,
          created_at: new Date().toISOString(),
        });
        console.log('[v0] Admin reply saved to in-memory storage');
        return NextResponse.json({ success: true, saved: 'memory' });
      }

      console.error('[v0] Thread not found for user:', userId);
      return NextResponse.json({ error: "Thread not found" }, { status: 404 });
    }

    if (action === 'get_threads') {
      let threads: any[] = [];
      let usedSupabase = false;

      // Try Supabase first
      if (supabase) {
        try {
          console.log('[v0] Fetching threads from Supabase...');
          // Fetch all threads ordered by creation date (newest first)
          const threadsResult = await trySupabaseOperation(() =>
            supabase.from('chat_threads').select('*').order('created_at', { ascending: false }).limit(100)
          );

          console.log('[v0] Supabase threads result:', { success: threadsResult.success, dataLength: threadsResult.data?.length, error: threadsResult.error });

          if (threadsResult.success && threadsResult.data) {
            usedSupabase = true;
            console.log('[v0] Processing', threadsResult.data.length, 'threads from Supabase');
            
            // For each thread, get the message count to show unread messages
            for (const thread of threadsResult.data) {
const messagesResult = await trySupabaseOperation(() =>
              supabase.from('chat_messages').select('message, created_at', { count: 'exact' })
                .eq('thread_id', thread.id)
                .order('created_at', { ascending: false })
            );

            let adminMessageCount = 0;
            let lastMessage = 'No messages';
            let lastTimestamp = thread.created_at;

            if (messagesResult.success && messagesResult.data && messagesResult.data.length > 0) {
              // Get the most recent message
              const recentMsg = messagesResult.data[0];
              const isAdmin = recentMsg.message?.startsWith('[ADMIN] ');
              lastMessage = isAdmin 
                ? recentMsg.message.replace('[ADMIN] ', '').substring(0, 100) 
                : recentMsg.message?.substring(0, 100) || 'No messages';
              lastTimestamp = recentMsg.created_at;

              // Count admin messages for unread indicator (messages starting with [ADMIN])
              adminMessageCount = messagesResult.data.filter((m: any) => m.message?.startsWith('[ADMIN] ')).length;
            }

              threads.push({
                id: thread.id,
                user_id: thread.user_id,
                user_name: thread.title || 'User',
                user_email: thread.title || 'N/A',
                title: thread.title,
                last_message: lastMessage,
                last_timestamp: lastTimestamp,
                unread_count: adminMessageCount,
              });
            }

            console.log('[v0] Successfully loaded', threads.length, 'threads from Supabase');
          } else {
            console.log('[v0] Supabase fetch failed or returned no data:', threadsResult.error);
          }
        } catch (error) {
          console.error('[v0] Error fetching Supabase threads:', error);
        }
      }

      // If no Supabase threads found, also check in-memory storage
      if (threads.length === 0) {
        console.log('[v0] No Supabase threads, checking in-memory storage...');
        threads = Array.from(inMemoryThreads.values()).map(thread => ({
          id: thread.id,
          user_id: thread.user_id,
          user_name: thread.user_name,
          user_email: thread.user_email,
          unread_count: thread.messages.filter((m: any) => m.role === 'admin').length,
          last_message: thread.messages.length > 0 ? thread.messages[thread.messages.length - 1].content.substring(0, 100) : 'No messages',
          last_timestamp: thread.messages.length > 0 ? thread.messages[thread.messages.length - 1].created_at : thread.created_at,
        }));
        
        if (threads.length > 0) {
          console.log('[v0] Loaded', threads.length, 'threads from in-memory storage');
        } else {
          console.log('[v0] No threads found in Supabase or memory - returning empty list');
        }
      }

      console.log('[v0] Returning total threads:', threads.length);
      return NextResponse.json({ threads });
    }

    if (action === 'delete_message') {
      if (!messageId) {
        return NextResponse.json({ error: "messageId required" }, { status: 400 });
      }

      // Try Supabase first
      if (supabase) {
        await trySupabaseOperation(() =>
          supabase.from('chat_messages').delete().eq('id', messageId)
        );
        return NextResponse.json({ success: true });
      }

      // Fall back to in-memory deletion
      for (const thread of inMemoryThreads.values()) {
        thread.messages = thread.messages.filter(m => m.id !== messageId);
      }
      return NextResponse.json({ success: true });
    }

    if (action === 'delete_thread') {
      if (!userId) {
        return NextResponse.json({ error: "userId required" }, { status: 400 });
      }

      // Try Supabase first
      if (supabase) {
        // Get the thread ID from the user_id
        const threadResult = await trySupabaseOperation(() =>
          supabase.from('chat_threads').select('id').eq('user_id', userId).single()
        );

        if (threadResult.success && threadResult.data) {
          const threadId = threadResult.data.id;
          
          // Delete all messages for this thread
          await trySupabaseOperation(() =>
            supabase.from('chat_messages').delete().eq('thread_id', threadId)
          );
          
          // Delete the thread itself
          await trySupabaseOperation(() =>
            supabase.from('chat_threads').delete().eq('id', threadId)
          );
          
          return NextResponse.json({ success: true });
        }
      }

      // Fall back to in-memory deletion
      inMemoryThreads.delete(userId);
      return NextResponse.json({ success: true });
    }

    if (action === 'get_all_users') {
      console.log('[v0] Fetching all registered users');
      let allUsers: any[] = [];

      // Try Supabase first
      if (supabase) {
        const usersResult = await trySupabaseOperation(() =>
          supabase.from('public_users').select('id, email, full_name, created_at').order('created_at', { ascending: false })
        );

        console.log('[v0] Supabase users result:', { success: usersResult.success, dataLength: usersResult.data?.length, error: usersResult.error });

        if (usersResult.success && usersResult.data) {
          allUsers = usersResult.data.map((user: any) => ({
            id: user.id,
            email: user.email || 'N/A',
            full_name: user.full_name || 'User',
            created_at: user.created_at,
          }));
          console.log('[v0] Successfully loaded', allUsers.length, 'users from Supabase');
        }
      }

      return NextResponse.json({ users: allUsers });
    }

    if (action === 'start_admin_thread') {
      if (!userId) {
        return NextResponse.json({ error: "userId required" }, { status: 400 });
      }

      console.log('[v0] Admin starting new thread with user:', userId);

      // Try Supabase first
      if (supabase) {
        // Check if thread already exists - use maybeSingle() to avoid error when no row found
        const { data: existingThread, error: checkError } = await supabase
          .from('chat_threads')
          .select('id')
          .eq('user_id', userId)
          .maybeSingle();

        // Only treat it as error if it's not the "no rows found" error
        if (checkError && checkError.code !== 'PGRST116') {
          console.error('[v0] Error checking thread:', checkError);
          return NextResponse.json({ error: checkError.message }, { status: 400 });
        }

        if (existingThread) {
          console.log('[v0] Thread already exists for user:', userId);
          return NextResponse.json({ success: true, threadId: existingThread.id, existing: true });
        }

        // Create new thread
        console.log('[v0] Creating new thread for user:', userId);
        const { data: newThread, error: createError } = await supabase
          .from('chat_threads')
          .insert({
            user_id: userId,
            title: `Chat with ${userName || userEmail || 'User'}`,
            status: 'open',
          })
          .select()
          .single();

        if (createError) {
          console.error('[v0] Failed to create admin thread:', createError);
          return NextResponse.json({ error: createError.message }, { status: 400 });
        }

        console.log('[v0] Created new admin thread:', newThread.id);
        return NextResponse.json({ success: true, threadId: newThread.id, existing: false });
      }

      // Fall back to in-memory
      console.log('[v0] Using in-memory storage for admin thread');
      let thread = inMemoryThreads.get(userId);
      if (!thread) {
        thread = {
          id: `thread_${userId}`,
          user_id: userId,
          user_name: userName || 'User',
          user_email: userEmail || 'N/A',
          created_at: new Date().toISOString(),
          messages: [],
        };
        inMemoryThreads.set(userId, thread);
        console.log('[v0] Created in-memory admin thread');
        return NextResponse.json({ success: true, threadId: thread.id, existing: false });
      }

      console.log('[v0] Thread already exists in-memory');
      return NextResponse.json({ success: true, threadId: thread.id, existing: true });
    }
  } catch (error) {
    console.error('[v0] Chat API error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Server error" },
      { status: 500 }
    );
  }
}
