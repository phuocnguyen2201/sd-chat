import { supabase } from './connection';
import { ApiResponse, Conversation, Files, Message, Reaction, UserProfile } from './types/supabse';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Constants } from '../constants/Constants';
import { Profile } from './types/user';

// 1. Authentication with displayname

export const authAPI = {
  async signUp(
    email: string, 
    password: string,
    public_key: string
  ): Promise<ApiResponse<{ user: any; isNewUser: boolean; hasSession: boolean }>> {
    try {
      /*
        The profile row is created by the on_auth_user_created trigger from this
        metadata. With email confirmation on there is no session yet, so the app
        can't insert it itself (RLS).
      */
      const { data: authData, error: authError } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { public_key } },
      })
      
    if (authError) throw authError
    if (!authData.user) {
      throw new Error('User creation failed - no user returned')
    }
    /*
      For an email that is already registered Supabase returns an obfuscated
      user with no identities (and sends nothing), so callers can't tell the
      difference - and must not file a private key under that fake id.
    */
    const isNewUser = (authData.user.identities?.length ?? 0) > 0
      return {
        data: { user: authData.user, isNewUser, hasSession: !!authData.session },
        error: null,
      }
    } catch (error) {
      return { data: null, error: error as Error }
    }
  },

  async resendConfirmation(email: string): Promise<ApiResponse<void>> {
    try {
      const { error } = await supabase.auth.resend({ type: 'signup', email })
      if (error) throw error
      return { data: null, error: null }
    } catch (error) {
      return { data: null, error: error as Error }
    }
  },

  async signIn(email: string, password: string): Promise<ApiResponse<{ user: any }>> {
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password
      })
      
      if (error) throw error
      return { data: { user: data.user }, error: null }
    } catch (error) {
      return { data: null, error: error as Error }
    }
  },

  async signOut(): Promise<ApiResponse<void>> {
    try {
      const { error } = await supabase.auth.signOut()
      if (error) throw error
      await AsyncStorage.removeItem('user');
      await AsyncStorage.removeItem('profile');
      return { data: null, error: null }
    } catch (error) {
      return { data: null, error: error as Error }
    }
  },

  async getCurrentUser(): Promise<ApiResponse<{ user: any }>> {
    try {
      const { data, error } = await supabase.auth.getUser()
      if (error) throw error
      return { data: { user: data.user }, error: null }
    } catch (error) {
      return { data: null, error: error as Error }
    }
  },
   async getProfileUser(userId: string): Promise<ApiResponse<UserProfile>> {
    try {
      const user = await AsyncStorage.getItem('user').then(data => data ? JSON.parse(data) : null);

      const { data: profileData, error: profileError } = await supabase
        .from('profiles')
        .select('*, files_profiles(*)')
        .eq('id', user?.id?? userId)
        .single()

      if(profileError) throw(`Message Error: ${profileError.message}`)

      const userProfile: UserProfile = {
        id: user?.id || '',
        email: user?.email || '',
        username: user?.user_metadata?.username || '',
        displayname: profileData?.displayname || null,
        avatar_url: profileData?.avatar_url || null,
        public_key: profileData?.public_key || null,
        created_at: user?.created_at || '',
        files_profiles: profileData?.files?.[0] || []
      }

      return { data: userProfile, error: null }
    } catch (error) {
      return { data: null, error: error as Error }
    }
  },
  async updatePassword(newPassword: string): Promise<ApiResponse<void>> {
    try {
      const { error } = await supabase.auth.updateUser({
        password: newPassword
      })
      if (error) throw error
      return { data: null, error: null }
    } catch (error) {
      return { data: null, error: error as Error }
    }
    },
    /**
     * Delete this account.
     *
     * Messages, reactions and their attachments are deliberately left where
     * they are. They are end-to-end encrypted, and the keys for them are
     * destroyed on the device as part of the same flow, so what stays behind
     * is ciphertext that nobody - this account included - holds a key for.
     *
     * What does go is everything that still means something without a key:
     * every conversation this account took part in, the participant rows that
     * tie people to those conversations, the avatar record, the profile and
     * the auth user.
     *
     * That part needs the service role, so it runs in the `delete-account`
     * Edge Function, which deletes whichever account the session belongs to.
     */
    async deleteAccount(): Promise<boolean> {
    try {
      const { error } = await supabase.functions.invoke('delete-account', { method: 'POST' })
      if (error) throw error

      // Only after the call: the function authenticates with this session.
      // Local scope, since the server-side session went with the user.
      await supabase.auth.signOut({ scope: 'local' })

      return true
    } catch (error) {
      console.error('Error deleting account:', error)
        return false
    }
  }
}

// 2. User Profiles
export const profileAPI = {
  async getProfile(userId: string): Promise<ApiResponse<UserProfile>> {
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .single()
      
      if (error) throw error
      return { data, error: null }
    } catch (error) {
      return { data: null, error: error as Error }
    }
  },
  async createProfile(profile: Partial<Pick<UserProfile, 'id' | 'username' | 'displayname' | 'avatar_url'>>): Promise<ApiResponse<UserProfile>> {
    try {
      const { data, error } = await supabase
        .from('profiles')
        .insert(profile)
        .select()
        .single()
      
      if (error) throw error
      return { data, error: null }
    } catch (error) {
      return { data: null, error: error as Error }
    }
  },
  async updateProfile(
    updates: Partial<Pick<UserProfile, 'id' |'username' | 'displayname' | 'avatar_url'>>
  ): Promise<ApiResponse<UserProfile>> {
    try {
      const { data, error } = await supabase
        .from('profiles')
        .update(updates)
        .eq('id', updates.id)
        .select()
        .maybeSingle()
      
      if (error) throw error

      return { data, error: null }
    } catch (error) {
      return { data: null, error: error as Error }
    }
  },

  // Everyone but the current user; optionally only names containing `search`, at most `limit`.
  async getAllProfiles({ search, limit }: { search?: string; limit?: number } = {}): Promise<ApiResponse<UserProfile[]>> {
    try {
      const user = await AsyncStorage.getItem('user').then(data => data ? JSON.parse(data) : null);
      let query = supabase
        .from('profiles')
        .select(`*, files_profiles(*)`)
        .neq('id', user?.id || '')
        .order('username')
      // Escaped, so a typed % or _ is matched as itself.
      if (search) query = query.ilike('displayname', `%${search.replace(/[\\%_]/g, '\\$&')}%`)
      if (limit) query = query.limit(limit)
      const { data, error } = await query

      if (error) throw error
      return { data, error: null }
    } catch (error) {
      return { data: null, error: error as Error }
    }
  },
  async getParticipantsPublicKey(userId: string[]): Promise<ApiResponse<Profile[]>> {
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .in('id', userId)
      
      if (error) throw error
      return { data: data as Profile[], error: null }
    } catch (error) {
      return { data: null, error: error as Error }
    }
  },
  async getImagesbyProfile(userId: string):Promise<ApiResponse<Files>>{
    try {
      const {data, error} = await supabase
      .from('files_profiles')
      .select('*')
      .eq('profile_id', userId)
      .eq('bucket_name', Constants.STORAGE_BUCKETS.AVATARS)

      if(error) throw error

      return {data: data?.[0] as Files | null, error: null}
    } catch (error) {
      return { data: null, error: error as Error }
    }
  },
    async getImagesbyGroup(groupId: string):Promise<ApiResponse<Files>>{
    try {
      const {data, error} = await supabase
      .from('files_group')
      .select('*')
      .eq('conversation_id', groupId)
      .eq('bucket_name', Constants.STORAGE_BUCKETS.AVATARS)
      if(error) throw error

      return {data: data?.[0] as Files | null, error: null}
    } catch (error) {
      return { data: null, error: error as Error }
    }
  }
  ,
  async removeAvatarsbyProfile(userId: string): Promise<ApiResponse<boolean>>{
    try {
      const error = await supabase
      .from('files')
      .delete()
      .eq('profile_id',userId)

      if(error) throw error

      return {data: true, error:null}
    } catch (error) {
      return { data: null, error: error as Error }
    }
  },
  async removeAvatarsbyGroup(groupId: string): Promise<ApiResponse<boolean>>{
    try {
       const error = await supabase
      .from('files')
      .delete()
      .eq('conversation_id',groupId)

      if(error) throw error

      return {data: true, error:null }
    } catch (error) {
      return { data: null, error: error as Error }
    }
  }
}
// 3. Conversations
export const conversationAPI = {
  async getOrCreateDM(otherUserId: string): Promise<ApiResponse<{ conversationId: string }>> {
    try {
      const { data, error } = await supabase.rpc('create_dm_conversation', {
        other_user_id: otherUserId
      })
      
      if (error) throw error
      return { data: { conversationId: data }, error: null }
    } catch (error) {
      return { data: null, error: error as Error }
    }
  },
  async verifyDMConversation(otherUserId: string): Promise<ApiResponse<{ conversation_id: string | null }>> {
    try {
      const user = await AsyncStorage.getItem('user').then(data => data ? JSON.parse(data) : null);
const { data, error } = await supabase.rpc('get_conversation_between_users', {
        _user_a: otherUserId,
        _user_b: user?.id || ''
      })
      if (error) throw error
      return { data: data?.[0] , error: null }
    }
    catch (error) {
      return { data: null, error: error as Error }
    }
  },

  async getConversations(): Promise<ApiResponse<Conversation[]>> {
    try {
      const { data, error } = await supabase
        .from('conversations')
        .select(`
          *,
          conversation_participants!inner(
            profiles!conversation_participants_user_id_fkey(id, username, displayname, avatar_url, public_key, files_profiles(*))
          ),
          files_group(*),
          messages(
            id,
            content,
            nonce,
            wrapped_key,
            key_nonce,
            signature,
            message_type,
            created_at,
            sender_id
          )
        `)
        .order('created_at', { foreignTable: 'messages', ascending: false })
        .limit(1, { foreignTable: 'messages' })
      /* return sample data

        {conversation_participants: 
          [{profiles: {id: 'user1', username: 'user1', displayname: 'User One', avatar_url: null, public_key: 'key1'}}, 
           {profiles: {id: 'user2', username: 'user2', displayname: 'User Two', avatar_url: null, public_key: 'key2'}}], 
            created_at: '2024-01-01T00:00:00.000Z', 
            created_by: 'user1', 
            id: 'conversation1', 
            is_group: false, 
            messages: [
              {content: 'Hello, User Two!', created_at: '2024-01-01T00:05:00.000Z', id: 'message1', message_type: 'text', sender_id: 'user1'}
          ], 
         name: null,
         epoch: 1}
      */
      if (error) throw error
      return { data, error: null }
    } catch (error) {
      return { data: null, error: error as Error }
    }
  },

  async createGroupConversation(
    name: string,
    userId: string,
    participantIds: string[]
  ): Promise<ApiResponse<Conversation>> {
    try {
      // Create conversation
      const { data: conversation, error: convError } = 
      await supabase.rpc('create_conversation_with_participants', {
        p_name: name,
        p_user_id: userId,
        p_group_users: participantIds
      })
      
      if (convError) throw(`Conversation creation error, ${convError}`);
      return { data: conversation[0], error: null };
    } catch (error) {
      return { data: null, error: error as Error };
    }
  },
  /** `kemCiphertext` is set for a hybrid (v2) wrap and null for X25519 only (v1). */
  async storeConversationKey(conversationId: string, userId: string, wrappedKey: string, nonce: string, other_Public_Key: string, kemCiphertext: string | null = null): Promise<ApiResponse<void>> {
    try {
      const { data, error } = await supabase
        .from('conversation_participants')
        .update({
          wrapped_key: wrappedKey,
          key_nonce: nonce,
          other_party_pub_key: other_Public_Key,
          kem_ciphertext: kemCiphertext,
          wrap_version: kemCiphertext ? 2 : 1,
        })
        .eq('conversation_id', conversationId)
        .eq('user_id', userId)
      
      if (error) throw error
      return { data: data, error: null }
    } catch (error) {
      return { data: null, error: error as Error }
    }
  },
  async getWrappedKeyRecipient(conversationId: string, currentUser: string): Promise<ApiResponse<Array<any>>>{
    try {
      const { data, error } = await supabase
        .from('conversation_participants')
        .select('wrapped_key, key_nonce, other_party_pub_key')
        .eq('conversation_id', conversationId)
        .neq('user_id', currentUser)
      
      if (error) throw error
      return { data, error: null }
    } catch (error) {
      return { data: null, error: error as Error }
    }
  },
  /**
   * Like storeConversationKey, but only writes a row that has no wrapped key
   * yet. The `wrapped_key is null` filter is applied by the database, so a row
   * another device filled in the meantime is never overwritten - overwriting
   * one is how a conversation ends up with two different keys.
   */
  async fillMissingConversationKey(conversationId: string, userId: string, wrappedKey: string, nonce: string, other_Public_Key: string, kemCiphertext: string | null = null): Promise<ApiResponse<void>> {
    try {
      const { error } = await supabase
        .from('conversation_participants')
        .update({
          wrapped_key: wrappedKey,
          key_nonce: nonce,
          other_party_pub_key: other_Public_Key,
          kem_ciphertext: kemCiphertext,
          wrap_version: kemCiphertext ? 2 : 1,
        })
        .eq('conversation_id', conversationId)
        .eq('user_id', userId)
        .is('wrapped_key', null)

      if (error) throw error
      return { data: undefined, error: null }
    } catch (error) {
      return { data: null, error: error as Error }
    }
  },
  async getParticipantKeyRows(conversationId: string): Promise<ApiResponse<Array<{ user_id: string; wrapped_key: string | null }>>> {
    try {
      const { data, error } = await supabase
        .from('conversation_participants')
        .select('user_id, wrapped_key')
        .eq('conversation_id', conversationId)

      if (error) throw error
      return { data: data as Array<{ user_id: string; wrapped_key: string | null }>, error: null }
    } catch (error) {
      return { data: null, error: error as Error }
    }
  },
  async hasMessages(conversationId: string): Promise<ApiResponse<boolean>> {
    try {
      const { count, error } = await supabase
        .from('messages')
        .select('id', { count: 'exact', head: true })
        .eq('conversation_id', conversationId)

      if (error) throw error
      return { data: (count ?? 0) > 0, error: null }
    } catch (error) {
      return { data: null, error: error as Error }
    }
  },
   async getWrappedKeyCurrent(conversationId: string, currentUser: string): Promise<ApiResponse<Array<any>>>{
    try {
      const { data, error } = await supabase
        .from('conversation_participants')
        .select('wrapped_key, key_nonce, other_party_pub_key, wrapped_by, kem_ciphertext, wrap_version')
        .eq('conversation_id', conversationId)
        .eq('user_id', currentUser)
      
      if (error) throw error
      return { data, error: null }
    } catch (error) {
      return { data: null, error: error as Error }
    }
  },
  async updateGroupAvatarForGroupChat(updates: Partial<Pick<Conversation, 'id' | 'avatar_url'>>): Promise<ApiResponse<boolean>>{
    try {
      const error = await supabase
      .from('conversations')
      .update({ avatar_url: updates.avatar_url })
      .eq('id', updates.id)

      if (error) throw error
      return { data: true, error: null}
    } catch (error) {
      return { data: false, error: error as Error }
    }
  },
  async getAvatarProfileForGroup(select: Partial<Pick<Conversation, 'id'>>): Promise<ApiResponse<Files>>{
    try {

      //Avatar for group must be link to conversation_id only
      const {data, error} = await supabase
      .from('files_group')
      .select('*')
      .eq('conversation_id', select.id)
      .eq('bucket_name', Constants.STORAGE_BUCKETS.AVATARS)

      if(error) throw error

      return { data: data?.[0] as Files || [], error: null};
    } catch (error) {
      return { data: null, error: error as Error }
    }
  },
  async getCurrentConversation(conversation_id: string) : Promise<ApiResponse<Conversation>>{
    try {
      const {data, error} = await supabase
      .from('conversations')
      .select(`*, 
        files_group(*), 
        conversation_participants(
          profiles!conversation_participants_user_id_fkey(id, files_profiles(*))
        )`)
      .eq('id', conversation_id).single()

      if(error) throw error

      return { data , error: null};
    } catch (error) {
      return { data: null, error: error as Error }
    }
  },

  /**
   * Removes the current user from a conversation (deletes their own
   * conversation_participants row only). This removes the chat from their
   * own list without touching the other participant's copy or message
   * history - it is not a delete-for-everyone.
   */
  async leaveConversation(conversationId: string, userId: string): Promise<ApiResponse<boolean>> {
    try {
      const { error } = await supabase
        .from('conversation_participants')
        .delete()
        .eq('conversation_id', conversationId)
        .eq('user_id', userId)

      if (error) throw error

      return { data: true, error: null }
    } catch (error) {
      return { data: null, error: error as Error }
    }
  }
}



// 4. Messages
export const messageAPI = {
  async sendMessage(
    conversationId: string,
    content: string,
    messageType: string = 'text',
    metadata?: any
  ): Promise<ApiResponse<Message>> {
    try {
      const user = await AsyncStorage.getItem('user').then(data => data ? JSON.parse(data) : null);
      if (!user) throw new Error('User not authenticated')
      
      const { data, error } = await supabase
        .from('messages')
        .insert({
          conversation_id: conversationId,
          content,
          sender_id: user.id,
          message_type: messageType,
          metadata
        })
        .select()
        .single()
      
      if (error) throw error

      return { data, error: null }
    } catch (error) {
      return { data: null, error: error as Error }
    }
  },
  async forwardMessage(forward: Message): Promise<ApiResponse<Message>>{
    try {
        const { data, error } = await supabase
        .from('messages')
        .insert([
          forward
        ])
        .select()
        .single();
         
      if (error) throw error

      return { data, error: null }
    } catch (error) {
      return { data: null, error: error as Error }
    }
  },

  async getMessages(
    conversationId: string,
    limit: number = 50,
    offset: number = 0
  ): Promise<ApiResponse<Message[]>> {
    try {
      const { data, error } = await supabase
        .from('messages')
        .select('*')
        .eq('conversation_id', conversationId)
        .order('created_at', { ascending: false })
        .range(offset, offset + limit - 1)
      
      if (error) throw error
      return { data, error: null }
    } catch (error) {
      return { data: null, error: error as Error }
    }
  },

  async markMessagesAsRead(
    conversationId: string,
    userId: string
  ): Promise<ApiResponse<void>> {
    try {
      const { error } = await supabase.rpc('mark_messages_as_read', {
        p_conversation_id: conversationId,
        p_user_id: userId
      })
      
      if (error) throw error
      return { data: null, error: null }
    } catch (error) {
      return { data: null, error: error as Error }
    }
  },
  async deleteMessage(messageId: string): Promise<ApiResponse<void>> {
    try {
      // RLS only lets a sender delete their own messages. Anything else
      // deletes nothing rather than failing, hence the row check.
      const { data, error } = await supabase
        .from('messages')
        .delete()
        .eq('id', messageId)
        .select('id')

      if (error) throw error
      if (!data?.length) throw new Error('Message not found or not yours to delete')
      return { data: null, error: null }
    } catch (error) {
      return { data: null, error: error as Error }
    }
  },
  async refreshMessage(messageId: string): Promise<ApiResponse<Message>>{
    try {
       const {data, error} = await supabase
        .from('messages')
        .select(`
          *,
          profiles!inner(*),
          files(*),
          reactions(*)
        `)
        .eq('id', messageId)
        .single();

        if(error) throw error
        return {data, error: null}
    } catch (error) {
      return { data: null, error: error as Error }
    }
  },
  async getMessageWithFileOrImage(messageId:string, conversation_id: string): Promise<ApiResponse<Message>> {
   try {
    const {data, error} = await supabase
        .from('messages')
        .select(`
          *,
          files(*)
        `)
        .eq('id', messageId)
        .eq('conversation_id', conversation_id)
        .in('message_type',['image','file'])
        .single();

        if(error) throw error
        return {data, error: null}
   } catch (error) {
    return { data: null, error: error as Error }
   } 
  }
}

// 5. Reactions
export const reactionAPI = {
  async verifyReaction(sender_id: string, msg_id: string){
    try {
      const {data, error} = await supabase
      .from('reactions')
      .select('id')
      .eq('sender_id',sender_id)
      .eq('message_id',msg_id)

      
      if (error) throw error
      return { data: data?.length > 0? true: false, error: null }
    }
    catch(error){
      return { data: null, error: error as Error }
    }
  },
  async insertReaction(sender_id: string, sender_username: string, emoji: string, message_id: string): Promise<ApiResponse<Reaction>>{
    try {
      const {data, error} = await supabase
      .from('reactions')
      .insert({
        sender_id: sender_id,
        sender_username: sender_username,
        emoji: emoji,
        message_id: message_id
      })
      .select()
      .single();

      if (error) throw error
      return { data, error: null }
    }
    catch (error) {
      return { data: null, error: error as Error }
    }
  },
  async updateReaction(sender_id: string, emoji: string, message_id: string): Promise<ApiResponse<Reaction>>{
    try {
       const {data, error} = await supabase
      .from('reactions')
      .update({
        emoji: emoji,
      })
      .eq('sender_id',sender_id)
      .eq('message_id',message_id)

      if (error) throw error
      return { data, error: null }
    } catch (error) {
      return { data: null, error: error as Error }
    }
  },
  async removeReaction(sender_id: string, message_id: string): Promise<ApiResponse<Reaction>>{
    try {
       const {data, error} = await supabase
      .from('reactions')
      .delete()
      .eq('sender_id', sender_id)
      .eq('id', message_id)

      if (error) throw error
      return { data, error: null }
    } catch (error) {
      return { data: null, error: error as Error }
    }
  }
}

// 7. Real-time Subscriptions
export const realtimeAPI = {
  subscribeToMessages(
    conversationId: string,
    callback: (message: Message) => void
  ) {
    return supabase
      .channel(`messages:${conversationId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${conversationId}`
        },
        (payload) => callback(payload.new as Message)
      )
      .subscribe()
  },

  subscribeToConversations(
    userId: string,
    callback: (conversation: Conversation) => void,
    onConversationUpdated?: (row: Pick<Conversation, 'id' | 'name' | 'avatar_url' | 'is_group' | 'peer_deleted_at'>) => void,
    onConnectionChange?: (connected: boolean) => void
  ) {
    return supabase
      .channel(`user-conversations:${userId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'conversation_participants',
          filter: `user_id=eq.${userId}`
        },
        async (payload) => {
          if (payload.eventType === 'INSERT') {
            const { data } = await supabase
              .from('conversations')
              .select(`
                *,
                conversation_participants!inner(
                  profiles!conversation_participants_user_id_fkey(id, username, displayname, avatar_url)
                )
              `)
              .eq('id', payload.new.conversation_id)
              .single()
            
            if (data) callback(data)
          }
        }
      )
      // Renames and avatar changes (#176). No filter: the conversations SELECT
      // policy means realtime only delivers rows this user is a member of.
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'conversations' },
        (payload) => {
          const row = payload.new as Conversation
          onConversationUpdated?.({
            id: row.id,
            name: row.name,
            avatar_url: row.avatar_url,
            is_group: row.is_group,
            peer_deleted_at: row.peer_deleted_at,
          })
        }
      )
      .subscribe((status) => onConnectionChange?.(status === 'SUBSCRIBED'))
  },

  // Header name for an open room (#176).
  subscribeToConversationRow(
    conversationId: string,
    callback: (row: Pick<Conversation, 'id' | 'name' | 'avatar_url' | 'is_group'>) => void
  ) {
    return supabase
      .channel(`conversation-row:${conversationId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'conversations',
          filter: `id=eq.${conversationId}`,
        },
        (payload) => {
          const row = payload.new as Conversation
          callback({ id: row.id, name: row.name, avatar_url: row.avatar_url, is_group: row.is_group })
        }
      )
      .subscribe()
  }
}
// 8. Utility Functions
export const channelsAndUsersAPI = {
  async getChannelsAndUsers(): Promise<ApiResponse<{ channels: Conversation[]; users: UserProfile[] }>> {
    try {
      const [channelsRes, usersRes] = await Promise.all([
        conversationAPI.getConversations(),
        profileAPI.getAllProfiles()
      ])
      if (channelsRes.error) throw channelsRes.error
      if (usersRes.error) throw usersRes.error
      return { data: { channels: channelsRes.data || [], users: usersRes.data || [] }, error: null }
    } catch (error) {
      return { data: null, error: error as Error }
    }
  }
}

// Helper function to get user's display name
export function getUserDisplayName(
  profile: Pick<UserProfile, 'displayname' | 'username'> | null | undefined
): string {
  if (!profile) return 'Unknown User'
  return profile.displayname || profile.username || 'Unknown User'
}