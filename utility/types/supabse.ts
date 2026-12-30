// types/supabase.ts
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string
          username: string
          displayname: string | null
          avatar_url: string | null
          created_at: string
        }
        Insert: {
          id: string
          username: string
          displayname?: string | null
          avatar_url?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          username?: string
          displayname?: string | null
          avatar_url?: string | null
          created_at?: string
        }
      }
      conversations: {
        Row: {
          id: string
          name: string | null
          is_group: boolean
          created_at: string
          created_by: string
        }
        Insert: {
          id?: string
          name?: string | null
          is_group?: boolean
          created_at?: string
          created_by: string
        }
        Update: {
          id?: string
          name?: string | null
          is_group?: boolean
          created_at?: string
          created_by?: string
        }
      }
      conversation_participants: {
        Row: {
          conversation_id: string
          user_id: string
          joined_at: string
        }
        Insert: {
          conversation_id: string
          user_id: string
          joined_at?: string
        }
        Update: {
          conversation_id?: string
          user_id?: string
          joined_at?: string
        }
      }
      messages: {
        Row: {
          id: string
          conversation_id: string
          sender_id: string
          content: string
          message_type: string
          metadata: Json | null
          created_at: string
          read_by: string[]
        }
        Insert: {
          id?: string
          conversation_id: string
          sender_id: string
          content: string
          message_type?: string
          metadata?: Json | null
          created_at?: string
          read_by?: string[]
        }
        Update: {
          id?: string
          conversation_id?: string
          sender_id?: string
          content?: string
          message_type?: string
          metadata?: Json | null
          created_at?: string
          read_by?: string[]
        }
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      create_dm_conversation: {
        Args: { other_user_id: string }
        Returns: string
      }
      mark_messages_as_read: {
        Args: { p_conversation_id: string; p_user_id: string }
        Returns: undefined
      }
    }
    Enums: {
      [_ in never]: never
    }
  }
}

// types/auth.ts
export interface UserProfile {
  id: string
  email: string
  username: string
  displayname: string | null
  avatar_url: string | null
  public_key: string | null
  signing_public_key?: string | null
  kem_public_key?: string | null
  pq_signing_public_key?: string | null
  created_at: string
  files_profiles: Files [] | null
}

export interface Files{
  id?: string | null
  profile_id?: string | null
  message_id?: string | null
  conversation_id?: string | null
  bucket_name: string 
  filepath: string
  token: string | null
  filename: string
  original_name: string
  mime_type: string
  file_size?: number | 0
  created_at?: string
  expiry_date?: string
  status?: boolean
}

export interface Conversation {
  id: string
  conversation_id: string | ''
  name: string | null
  is_group: boolean
  created_at: string
  created_by: string
  avatar_url: string
  /** Set when the other person of a 1-1 chat deleted their account: the chat is archived. */
  peer_deleted_at?: string | null
  conversation_participants: Array<{
    profiles: Pick<UserProfile, 'id' | 'username' | 'displayname'| 'avatar_url'| 'files_profiles'>
  }>
  
  files_group: Array<Files>
  messages?: Message[]
}

export interface Message {
  id?: string;
  conversation_id?: string;
  sender_id: string | null;
  message_type?: string;
  content?: string;
  nonce?: string;
  wrapped_key?: string;
  key_nonce?: string;
  displayname?: string;
  reactions?: Array<Reaction>;
  files?: Array<Files>;
  is_forward?: boolean;
  created_at?: string;
  /** Sender's Ed25519 signature over the row (security #8c); null on older messages. */
  signature?: string | null;
  /** Sender's ML-DSA-87 signature over the same fields (PQC step E); null on older messages. */
  pq_signature?: string | null;
}

export interface Reaction {
  id: string
  sender_id: string
  sender_username: string
  emoji: string
  message_id: string
}

export interface ApiResponse<T> {
  data: T | null
  error: Error | null
}