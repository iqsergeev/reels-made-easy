export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      account_addons: {
        Row: {
          created_at: string
          currency: string | null
          expires_at: string | null
          id: string
          last_contract_id: string | null
          lava_contract_id: string | null
          lava_event_at: string | null
          platform: string | null
          source: string
          status: string
          updated_at: string
          user_id: string
          zernio_account_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          currency?: string | null
          expires_at?: string | null
          id?: string
          last_contract_id?: string | null
          lava_contract_id?: string | null
          lava_event_at?: string | null
          platform?: string | null
          source?: string
          status?: string
          updated_at?: string
          user_id: string
          zernio_account_id?: string | null
        }
        Update: {
          created_at?: string
          currency?: string | null
          expires_at?: string | null
          id?: string
          last_contract_id?: string | null
          lava_contract_id?: string | null
          lava_event_at?: string | null
          platform?: string | null
          source?: string
          status?: string
          updated_at?: string
          user_id?: string
          zernio_account_id?: string | null
        }
        Relationships: []
      }
      agent_tasks: {
        Row: {
          created_at: string
          current_step: string | null
          is_tester: boolean
          key: string
          kind: string
          next_steps: NonNullable<Json>
          owner_action: string | null
          pr_url: string | null
          product: string | null
          progress: number
          remaining: string | null
          role: string | null
          sort: number
          status: string
          title: string
          updated_at: string
          version: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          current_step?: string | null
          is_tester?: boolean
          key: string
          kind?: string
          next_steps?: NonNullable<Json>
          owner_action?: string | null
          pr_url?: string | null
          product?: string | null
          progress?: number
          remaining?: string | null
          role?: string | null
          sort?: number
          status?: string
          title: string
          updated_at?: string
          version?: string | null
        }
        Update: {
          created_at?: string
          current_step?: string | null
          is_tester?: boolean
          key?: string
          kind?: string
          next_steps?: NonNullable<Json>
          owner_action?: string | null
          pr_url?: string | null
          product?: string | null
          progress?: number
          remaining?: string | null
          role?: string | null
          sort?: number
          status?: string
          title?: string
          updated_at?: string
          version?: string | null
        }
        Relationships: []
      }
      api_keys: {
        Row: {
          created_at: string
          id: string
          key_hash: string
          last_used_at: string | null
          name: string
          prefix: string
          rate_count: number
          rate_window_start: string | null
          revoked_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          key_hash: string
          last_used_at?: string | null
          name?: string
          prefix: string
          rate_count?: number
          rate_window_start?: string | null
          revoked_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          key_hash?: string
          last_used_at?: string | null
          name?: string
          prefix?: string
          rate_count?: number
          rate_window_start?: string | null
          revoked_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      yapping_recording_uploads: {
        Row: {
          id: string
          user_id: string
          mime_type: string
          byte_size: number
          created_at: string
          finalized_at: string | null
        }
        Insert: {
          id: string
          user_id: string
          mime_type: string
          byte_size: number
          created_at?: string
          finalized_at?: string | null
        }
        Update: {
          id?: string
          user_id?: string
          mime_type?: string
          byte_size?: number
          created_at?: string
          finalized_at?: string | null
        }
        Relationships: []
      }
      verified_legacy_lava_roots: {
        Row: { root_contract_id: string; product_id: string; offer_id: string; buyer_email: string; verified_at: string }
        Insert: { root_contract_id: string; product_id: string; offer_id: string; buyer_email: string; verified_at?: string }
        Update: never
        Relationships: []
      }
      verified_backings_checkouts: {
        Row: {
          id: string
          user_id: string
          buyer_email: string
          product_id: string
          offer_id: string
          product_name: string
          offer_name: string
          state: string
          root_contract_id: string | null
          payment_url: string | null
          event_at: string | null
          created_at: string
        }
        Insert: {
          id: string
          user_id: string
          buyer_email: string
          product_id: string
          offer_id: string
          product_name: string
          offer_name: string
          state?: string
          root_contract_id?: string | null
          payment_url?: string | null
          event_at?: string | null
          created_at?: string
        }
        Update: {
          state?: string
          root_contract_id?: string | null
          payment_url?: string | null
          event_at?: string | null
        }
        Relationships: []
      }
      verified_production_purchases: {
        Row: {
          contract_id: string
          user_id: string
          provider: string
          offer_id: string
          verified_at: string
        }
        Insert: {
          contract_id: string
          user_id: string
          provider: string
          offer_id: string
          verified_at?: string
        }
        Update: {
          contract_id?: string
          user_id?: string
          provider?: string
          offer_id?: string
          verified_at?: string
        }
        Relationships: []
      }
      app_settings: {
        Row: {
          key: string
          updated_at: string
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          key: string
          updated_at?: string
          value?: NonNullable<Json>
        }
        Update: {
          key?: string
          updated_at?: string
          value?: NonNullable<Json>
        }
        Relationships: []
      }
      author_answers: {
        Row: {
          answer: string
          created_at: string
          followup: boolean
          id: string
          question: string
          topic: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          answer: string
          created_at?: string
          followup?: boolean
          id?: string
          question: string
          topic: string
          user_id: string
        }
        Update: {
          answer?: string
          created_at?: string
          followup?: boolean
          id?: string
          question?: string
          topic?: string
          user_id?: string
        }
        Relationships: []
      }
      author_profiles: {
        Row: {
          batch: NonNullable<Json>
          confirmed_at: string | null
          created_at: string
          current: Json | null
          profile: Json | null
          scenarios: Json | null
          scenarios_at: string | null
          stage: string
          status: string
          topics: NonNullable<Json>
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          batch?: NonNullable<Json>
          confirmed_at?: string | null
          created_at?: string
          current?: Json | null
          profile?: Json | null
          scenarios?: Json | null
          scenarios_at?: string | null
          stage?: string
          status?: string
          topics?: NonNullable<Json>
          updated_at?: string
          user_id: string
        }
        Update: {
          batch?: NonNullable<Json>
          confirmed_at?: string | null
          created_at?: string
          current?: Json | null
          profile?: Json | null
          scenarios?: Json | null
          scenarios_at?: string | null
          stage?: string
          status?: string
          topics?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      email_verification_tokens: {
        Row: {
          created_at: string
          email: string
          expires_at: string
          id: string
          token_hash: string
          used_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          expires_at: string
          id?: string
          token_hash: string
          used_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          token_hash?: string
          used_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      generated_content: {
        Row: {
          aspect: string | null
          created_at: string
          file_path: string | null
          hidden: boolean
          id: string
          kind: string
          model: string
          params: Json
          prompt: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          aspect?: string | null
          created_at?: string
          file_path?: string | null
          hidden?: boolean
          id?: string
          kind: string
          model: string
          params?: Json
          prompt?: string
          status?: string
          user_id: string
        }
        Update: {
          aspect?: string | null
          created_at?: string
          file_path?: string | null
          hidden?: boolean
          id?: string
          kind?: string
          model?: string
          params?: Json
          prompt?: string
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      keyword_bot_followups: {
        Row: {
          bot_id: string
          created_at: string
          error: string | null
          id: string
          kind: string
          log_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          bot_id: string
          created_at?: string
          error?: string | null
          id?: string
          kind: string
          log_id: string
          status: string
        }
        Update: {
          bot_id?: string
          created_at?: string
          error?: string | null
          id?: string
          kind?: string
          log_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "keyword_bot_followups_bot_id_fkey"
            columns: ["bot_id"]
            isOneToOne: false
            referencedRelation: "keyword_bots"
            referencedColumns: ["id"]
          },
        ]
      }
      keyword_bots: {
        Row: {
          account_username: string | null
          check_follow: boolean
          comment_replies: string[]
          created_at: string
          dm_text: string
          exact_match: boolean
          extra_delay_minutes: number
          extra_enabled: boolean
          extra_text: string
          follow_text: string
          id: string
          is_active: boolean
          keywords: string[]
          link_title: string
          link_url: string
          match_any: boolean
          name: string
          platform: string
          post_ids: string[]
          posts_scope: string
          reminder_enabled: boolean
          reminder_text: string
          sync_error: string | null
          synced_keywords: string[]
          trigger: string
          updated_at: string
          use_workshop_words: boolean
          user_id: string
          zernio_account_id: string
          zernio_automation_ids: string[]
        }
        ComputedFields: never
        Insert: {
          account_username?: string | null
          check_follow?: boolean
          comment_replies?: string[]
          created_at?: string
          dm_text?: string
          exact_match?: boolean
          extra_delay_minutes?: number
          extra_enabled?: boolean
          extra_text?: string
          follow_text?: string
          id?: string
          is_active?: boolean
          keywords?: string[]
          link_title?: string
          link_url?: string
          match_any?: boolean
          name?: string
          platform: string
          post_ids?: string[]
          posts_scope?: string
          reminder_enabled?: boolean
          reminder_text?: string
          sync_error?: string | null
          synced_keywords?: string[]
          trigger?: string
          updated_at?: string
          use_workshop_words?: boolean
          user_id: string
          zernio_account_id: string
          zernio_automation_ids?: string[]
        }
        Update: {
          account_username?: string | null
          check_follow?: boolean
          comment_replies?: string[]
          created_at?: string
          dm_text?: string
          exact_match?: boolean
          extra_delay_minutes?: number
          extra_enabled?: boolean
          extra_text?: string
          follow_text?: string
          id?: string
          is_active?: boolean
          keywords?: string[]
          link_title?: string
          link_url?: string
          match_any?: boolean
          name?: string
          platform?: string
          post_ids?: string[]
          posts_scope?: string
          reminder_enabled?: boolean
          reminder_text?: string
          sync_error?: string | null
          synced_keywords?: string[]
          trigger?: string
          updated_at?: string
          use_workshop_words?: boolean
          user_id?: string
          zernio_account_id?: string
          zernio_automation_ids?: string[]
        }
        Relationships: []
      }
      mcp_client_usage: {
        Row: {
          client: string
          detected_by: string
          first_seen_at: string
          last_seen_at: string
          oauth: boolean
          requests: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          client: string
          detected_by?: string
          first_seen_at?: string
          last_seen_at?: string
          oauth?: boolean
          requests?: number
          user_id: string
        }
        Update: {
          client?: string
          detected_by?: string
          first_seen_at?: string
          last_seen_at?: string
          oauth?: boolean
          requests?: number
          user_id?: string
        }
        Relationships: []
      }
      mcp_oauth_clients: {
        Row: {
          client_id: string
          client_name: string
          created_at: string
          redirect_uris: string[]
        }
        ComputedFields: never
        Insert: {
          client_id: string
          client_name?: string
          created_at?: string
          redirect_uris: string[]
        }
        Update: {
          client_id?: string
          client_name?: string
          created_at?: string
          redirect_uris?: string[]
        }
        Relationships: []
      }
      mcp_oauth_codes: {
        Row: {
          api_key_id: string
          client_id: string
          code_challenge: string
          code_hash: string
          created_at: string
          expires_at: string
          redirect_uri: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          api_key_id: string
          client_id: string
          code_challenge: string
          code_hash: string
          created_at?: string
          expires_at: string
          redirect_uri: string
          used_at?: string | null
        }
        Update: {
          api_key_id?: string
          client_id?: string
          code_challenge?: string
          code_hash?: string
          created_at?: string
          expires_at?: string
          redirect_uri?: string
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "mcp_oauth_codes_api_key_id_fkey"
            columns: ["api_key_id"]
            isOneToOne: false
            referencedRelation: "api_keys"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mcp_oauth_codes_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "mcp_oauth_clients"
            referencedColumns: ["client_id"]
          },
        ]
      }
      mcp_oauth_tokens: {
        Row: {
          api_key_id: string
          client_id: string
          created_at: string
          expires_at: string
          id: string
          kind: string
          revoked_at: string | null
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          api_key_id: string
          client_id: string
          created_at?: string
          expires_at: string
          id?: string
          kind: string
          revoked_at?: string | null
          token_hash: string
        }
        Update: {
          api_key_id?: string
          client_id?: string
          created_at?: string
          expires_at?: string
          id?: string
          kind?: string
          revoked_at?: string | null
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "mcp_oauth_tokens_api_key_id_fkey"
            columns: ["api_key_id"]
            isOneToOne: false
            referencedRelation: "api_keys"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mcp_oauth_tokens_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "mcp_oauth_clients"
            referencedColumns: ["client_id"]
          },
        ]
      }
      oki_feedback: {
        Row: {
          choice: string | null
          classified_at: string | null
          cluster_id: string | null
          context: string
          created_at: string
          id: string
          kind: string | null
          point: string
          rating: number | null
          section: string
          text: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          choice?: string | null
          classified_at?: string | null
          cluster_id?: string | null
          context?: string
          created_at?: string
          id?: string
          kind?: string | null
          point?: string
          rating?: number | null
          section?: string
          text?: string
          user_id: string
        }
        Update: {
          choice?: string | null
          classified_at?: string | null
          cluster_id?: string | null
          context?: string
          created_at?: string
          id?: string
          kind?: string | null
          point?: string
          rating?: number | null
          section?: string
          text?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "oki_feedback_cluster_id_fkey"
            columns: ["cluster_id"]
            isOneToOne: false
            referencedRelation: "oki_feedback_clusters"
            referencedColumns: ["id"]
          },
        ]
      }
      oki_feedback_clusters: {
        Row: {
          created_at: string
          id: string
          section: string
          title: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          section: string
          title: string
        }
        Update: {
          created_at?: string
          id?: string
          section?: string
          title?: string
        }
        Relationships: []
      }
      oki_feedback_state: {
        Row: {
          asked_count: number
          last_asked_at: string | null
          opted_out: boolean
          snoozed_until: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          asked_count?: number
          last_asked_at?: string | null
          opted_out?: boolean
          snoozed_until?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          asked_count?: number
          last_asked_at?: string | null
          opted_out?: boolean
          snoozed_until?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      oki_voice_usage: {
        Row: {
          day: string
          stt_calls: number
          tts_chars: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          day: string
          stt_calls?: number
          tts_chars?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          day?: string
          stt_calls?: number
          tts_chars?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      onboarding_chats: {
        Row: {
          ai_calls: number
          ai_calls_day: string | null
          chat_epoch: number
          completed_at: string | null
          created_at: string
          headlines_used: number
          help_turns: NonNullable<Json>
          state: NonNullable<Json>
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          ai_calls?: number
          ai_calls_day?: string | null
          chat_epoch?: number
          completed_at?: string | null
          created_at?: string
          headlines_used?: number
          help_turns?: NonNullable<Json>
          state?: NonNullable<Json>
          updated_at?: string
          user_id: string
        }
        Update: {
          ai_calls?: number
          ai_calls_day?: string | null
          chat_epoch?: number
          completed_at?: string | null
          created_at?: string
          headlines_used?: number
          help_turns?: NonNullable<Json>
          state?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      post_stats: {
        Row: {
          account_id: string | null
          analytics_state: string
          avg_watch_ms: number | null
          code_word: string | null
          code_word_comments: number | null
          comments: number | null
          comments_state: string
          completion_rate: number | null
          fetched_at: string
          platform: string
          platform_post_id: string | null
          published_at: string | null
          user_id: string
          views: number | null
          zernio_post_id: string
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          analytics_state?: string
          avg_watch_ms?: number | null
          code_word?: string | null
          code_word_comments?: number | null
          comments?: number | null
          comments_state?: string
          completion_rate?: number | null
          fetched_at?: string
          platform: string
          platform_post_id?: string | null
          published_at?: string | null
          user_id: string
          views?: number | null
          zernio_post_id: string
        }
        Update: {
          account_id?: string | null
          analytics_state?: string
          avg_watch_ms?: number | null
          code_word?: string | null
          code_word_comments?: number | null
          comments?: number | null
          comments_state?: string
          completion_rate?: number | null
          fetched_at?: string
          platform?: string
          platform_post_id?: string | null
          published_at?: string | null
          user_id?: string
          views?: number | null
          zernio_post_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          about: string | null
          auto_approve: boolean
          autopilot_accept_backings: boolean
          autopilot_plan_only: boolean
          autopilot_auto_publish: boolean
          autopilot_music_artist: string | null
          autopilot_music_audio_id: string | null
          autopilot_music_keep_video_sound: boolean
          autopilot_music_mode: string
          autopilot_music_title: string | null
          autopilot_reel_type: string
          autopilot_reel_type_last: string | null
          brief_audience: string | null
          brief_notes: string[] | null
          brief_product: string | null
          brief_tone: string | null
          code_word: string | null
          code_word_mode: string
          code_word_reward: string | null
          email_verified_at: string | null
          email_verified_for: string | null
          facebook_connected_at: string | null
          facebook_page_name: string | null
          first_name: string | null
          gallery_autopilot: boolean
          gallery_autopilot_cursor: string | null
          instagram_connected_at: string | null
          instagram_reels_mode: string
          instagram_trial_graduation: string
          instagram_username: string | null
          last_name: string | null
          lava_contract_id: string | null
          lava_event_at: string | null
          music_recent: NonNullable<Json>
          niche: string | null
          niche_subtype: string | null
          oki_act_without_asking: boolean
          posting_slots: string[] | null
          settings: NonNullable<Json>
          site_url: string | null
          social_links: string[] | null
          subscription_expires_at: string | null
          subscription_status: string
          tiktok_connected_at: string | null
          tiktok_username: string | null
          unpack_answers: Json | null
          unpack_completed_at: string | null
          unpack_profile: Json | null
          user_id: string
          workshop_scenario: boolean
          zernio_account_id: string | null
          zernio_facebook_account_id: string | null
          zernio_profile_id: string | null
          zernio_tiktok_account_id: string | null
        }
        ComputedFields: never
        Insert: {
          about?: string | null
          auto_approve?: boolean
          autopilot_accept_backings?: boolean
          autopilot_plan_only?: boolean
          autopilot_auto_publish?: boolean
          autopilot_music_artist?: string | null
          autopilot_music_audio_id?: string | null
          autopilot_music_keep_video_sound?: boolean
          autopilot_music_mode?: string
          autopilot_music_title?: string | null
          autopilot_reel_type?: string
          autopilot_reel_type_last?: string | null
          brief_audience?: string | null
          brief_notes?: string[] | null
          brief_product?: string | null
          brief_tone?: string | null
          code_word?: string | null
          code_word_mode?: string
          code_word_reward?: string | null
          email_verified_at?: string | null
          email_verified_for?: string | null
          facebook_connected_at?: string | null
          facebook_page_name?: string | null
          first_name?: string | null
          gallery_autopilot?: boolean
          gallery_autopilot_cursor?: string | null
          instagram_connected_at?: string | null
          instagram_reels_mode?: string
          instagram_trial_graduation?: string
          instagram_username?: string | null
          last_name?: string | null
          lava_contract_id?: string | null
          lava_event_at?: string | null
          music_recent?: NonNullable<Json>
          niche?: string | null
          niche_subtype?: string | null
          oki_act_without_asking?: boolean
          posting_slots?: string[] | null
          settings?: NonNullable<Json>
          site_url?: string | null
          social_links?: string[] | null
          subscription_expires_at?: string | null
          subscription_status?: string
          tiktok_connected_at?: string | null
          tiktok_username?: string | null
          unpack_answers?: Json | null
          unpack_completed_at?: string | null
          unpack_profile?: Json | null
          user_id: string
          workshop_scenario?: boolean
          zernio_account_id?: string | null
          zernio_facebook_account_id?: string | null
          zernio_profile_id?: string | null
          zernio_tiktok_account_id?: string | null
        }
        Update: {
          about?: string | null
          auto_approve?: boolean
          autopilot_accept_backings?: boolean
          autopilot_plan_only?: boolean
          autopilot_auto_publish?: boolean
          autopilot_music_artist?: string | null
          autopilot_music_audio_id?: string | null
          autopilot_music_keep_video_sound?: boolean
          autopilot_music_mode?: string
          autopilot_music_title?: string | null
          autopilot_reel_type?: string
          autopilot_reel_type_last?: string | null
          brief_audience?: string | null
          brief_notes?: string[] | null
          brief_product?: string | null
          brief_tone?: string | null
          code_word?: string | null
          code_word_mode?: string
          code_word_reward?: string | null
          email_verified_at?: string | null
          email_verified_for?: string | null
          facebook_connected_at?: string | null
          facebook_page_name?: string | null
          first_name?: string | null
          gallery_autopilot?: boolean
          gallery_autopilot_cursor?: string | null
          instagram_connected_at?: string | null
          instagram_reels_mode?: string
          instagram_trial_graduation?: string
          instagram_username?: string | null
          last_name?: string | null
          lava_contract_id?: string | null
          lava_event_at?: string | null
          music_recent?: NonNullable<Json>
          niche?: string | null
          niche_subtype?: string | null
          oki_act_without_asking?: boolean
          posting_slots?: string[] | null
          settings?: NonNullable<Json>
          site_url?: string | null
          social_links?: string[] | null
          subscription_expires_at?: string | null
          subscription_status?: string
          tiktok_connected_at?: string | null
          tiktok_username?: string | null
          unpack_answers?: Json | null
          unpack_completed_at?: string | null
          unpack_profile?: Json | null
          user_id?: string
          workshop_scenario?: boolean
          zernio_account_id?: string | null
          zernio_facebook_account_id?: string | null
          zernio_profile_id?: string | null
          zernio_tiktok_account_id?: string | null
        }
        Relationships: []
      }
      reach_template_text_layers: {
        Row: {
          align: string
          box_alpha: number | null
          box_color: string | null
          content: string
          created_at: string
          end_sec: number | null
          font_color: string | null
          font_size: number | null
          font_weight: string | null
          height: number | null
          id: string
          region: string
          start_sec: number
          stroke_color: string | null
          stroke_width: number | null
          template_id: string
          width: number | null
          x: number
          y: number
          z_index: number
        }
        ComputedFields: never
        Insert: {
          align?: string
          box_alpha?: number | null
          box_color?: string | null
          content: string
          created_at?: string
          end_sec?: number | null
          font_color?: string | null
          font_size?: number | null
          font_weight?: string | null
          height?: number | null
          id?: string
          region?: string
          start_sec?: number
          stroke_color?: string | null
          stroke_width?: number | null
          template_id: string
          width?: number | null
          x: number
          y: number
          z_index?: number
        }
        Update: {
          align?: string
          box_alpha?: number | null
          box_color?: string | null
          content?: string
          created_at?: string
          end_sec?: number | null
          font_color?: string | null
          font_size?: number | null
          font_weight?: string | null
          height?: number | null
          id?: string
          region?: string
          start_sec?: number
          stroke_color?: string | null
          stroke_width?: number | null
          template_id?: string
          width?: number | null
          x?: number
          y?: number
          z_index?: number
        }
        Relationships: [
          {
            foreignKeyName: "reach_template_text_layers_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "reach_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      reach_templates: {
        Row: {
          analyzed_at: string | null
          audio_path: string | null
          created_at: string
          cut_frame: number | null
          cut_point_sec: number | null
          duration_sec: number | null
          error: string | null
          fps: number | null
          head_path: string | null
          height: number | null
          hook_duration_sec: number | null
          hook_type: string | null
          id: string
          insert_end_sec: number | null
          insert_position: string | null
          insert_start_sec: number | null
          manual_layers: Json | null
          origin: string
          owner_user_id: string | null
          preview_path: string | null
          source_key: string
          source_path: string | null
          source_url: string | null
          status: string
          tail_path: string | null
          width: number | null
        }
        ComputedFields: never
        Insert: {
          analyzed_at?: string | null
          audio_path?: string | null
          created_at?: string
          cut_frame?: number | null
          cut_point_sec?: number | null
          duration_sec?: number | null
          error?: string | null
          fps?: number | null
          head_path?: string | null
          height?: number | null
          hook_duration_sec?: number | null
          hook_type?: string | null
          id?: string
          insert_end_sec?: number | null
          insert_position?: string | null
          insert_start_sec?: number | null
          manual_layers?: Json | null
          origin: string
          owner_user_id?: string | null
          preview_path?: string | null
          source_key: string
          source_path?: string | null
          source_url?: string | null
          status?: string
          tail_path?: string | null
          width?: number | null
        }
        Update: {
          analyzed_at?: string | null
          audio_path?: string | null
          created_at?: string
          cut_frame?: number | null
          cut_point_sec?: number | null
          duration_sec?: number | null
          error?: string | null
          fps?: number | null
          head_path?: string | null
          height?: number | null
          hook_duration_sec?: number | null
          hook_type?: string | null
          id?: string
          insert_end_sec?: number | null
          insert_position?: string | null
          insert_start_sec?: number | null
          manual_layers?: Json | null
          origin?: string
          owner_user_id?: string | null
          preview_path?: string | null
          source_key?: string
          source_path?: string | null
          source_url?: string | null
          status?: string
          tail_path?: string | null
          width?: number | null
        }
        Relationships: []
      }
      reel_batch_assets: {
        Row: {
          backing_kind: string | null
          batch_id: string
          code_word: string | null
          code_word_reward: string | null
          content_type: string
          created_at: string
          file_name: string
          file_size: number
          hook_text: string | null
          id: string
          kind: string | null
          object_path: string
          scenario_caption: string | null
          text_style: Json | null
          video_options: Json | null
        }
        ComputedFields: never
        Insert: {
          backing_kind?: string | null
          batch_id: string
          code_word?: string | null
          code_word_reward?: string | null
          content_type: string
          created_at?: string
          file_name: string
          file_size: number
          hook_text?: string | null
          id?: string
          kind?: never
          object_path: string
          scenario_caption?: string | null
          text_style?: Json | null
          video_options?: Json | null
        }
        Update: {
          backing_kind?: string | null
          batch_id?: string
          code_word?: string | null
          code_word_reward?: string | null
          content_type?: string
          created_at?: string
          file_name?: string
          file_size?: number
          hook_text?: string | null
          id?: string
          kind?: never
          object_path?: string
          scenario_caption?: string | null
          text_style?: Json | null
          video_options?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "reel_batch_assets_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "reel_batches"
            referencedColumns: ["id"]
          },
        ]
      }
      reel_batch_outputs: {
        Row: {
          approved_at: string | null
          autopilot_scheduled: boolean
          batch_id: string
          caption: string | null
          created_at: string
          hook_text: string
          id: string
          object_path: string
          poster_path: string | null
          publish_status: string
          scheduled_for: string | null
          sequence: number
          video_options: Json | null
          zernio_post_id: string | null
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          autopilot_scheduled?: boolean
          batch_id: string
          caption?: string | null
          created_at?: string
          hook_text: string
          id?: string
          object_path: string
          poster_path?: string | null
          publish_status?: string
          scheduled_for?: string | null
          sequence: number
          video_options?: Json | null
          zernio_post_id?: string | null
        }
        Update: {
          approved_at?: string | null
          autopilot_scheduled?: boolean
          batch_id?: string
          caption?: string | null
          created_at?: string
          hook_text?: string
          id?: string
          object_path?: string
          poster_path?: string | null
          publish_status?: string
          scheduled_for?: string | null
          sequence?: number
          video_options?: Json | null
          zernio_post_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "reel_batch_outputs_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "reel_batches"
            referencedColumns: ["id"]
          },
        ]
      }
      reel_batches: {
        Row: {
          created_at: string
          id: string
          kind: string
          lang: string
          music_track_id: string | null
          niche: string | null
          reel_style: string
          skipped_sources: number
          source_count: number
          status: string
          template_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          kind?: string
          lang?: string
          music_track_id?: string | null
          niche?: string | null
          reel_style?: string
          skipped_sources?: number
          source_count: number
          status?: string
          template_id?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          lang?: string
          music_track_id?: string | null
          niche?: string | null
          reel_style?: string
          skipped_sources?: number
          source_count?: number
          status?: string
          template_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reel_batches_music_track_id_fkey"
            columns: ["music_track_id"]
            isOneToOne: false
            referencedRelation: "scenario_music_tracks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reel_batches_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "reach_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      reel_output_publications: {
        Row: {
          account_id: string
          error_message: string | null
          output_id: string
          platform: string
          post_url: string | null
          published_at: string | null
          scheduled_for: string | null
          status: string
          updated_at: string
          zernio_post_id: string | null
        }
        ComputedFields: never
        Insert: {
          account_id?: string
          error_message?: string | null
          output_id: string
          platform: string
          post_url?: string | null
          published_at?: string | null
          scheduled_for?: string | null
          status?: string
          updated_at?: string
          zernio_post_id?: string | null
        }
        Update: {
          account_id?: string
          error_message?: string | null
          output_id?: string
          platform?: string
          post_url?: string | null
          published_at?: string | null
          scheduled_for?: string | null
          status?: string
          updated_at?: string
          zernio_post_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "reel_output_publications_output_id_fkey"
            columns: ["output_id"]
            isOneToOne: false
            referencedRelation: "reel_batch_outputs"
            referencedColumns: ["id"]
          },
        ]
      }
      referral_earnings: {
        Row: {
          created_at: string
          currency: string
          event_type: string
          id: string
          payment_amount: number
          payment_id: string
          referred_user_id: string
          referrer_user_id: string
          reward_amount: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          currency: string
          event_type: string
          id?: string
          payment_amount: number
          payment_id: string
          referred_user_id: string
          referrer_user_id: string
          reward_amount: number
        }
        Update: {
          created_at?: string
          currency?: string
          event_type?: string
          id?: string
          payment_amount?: number
          payment_id?: string
          referred_user_id?: string
          referrer_user_id?: string
          reward_amount?: number
        }
        Relationships: []
      }
      referrals: {
        Row: {
          code: string
          created_at: string
          referred_user_id: string
          referrer_user_id: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          referred_user_id: string
          referrer_user_id: string
        }
        Update: {
          code?: string
          created_at?: string
          referred_user_id?: string
          referrer_user_id?: string
        }
        Relationships: []
      }
      referrers: {
        Row: {
          clicks: number
          code: string
          created_at: string
          email: string
          enabled: boolean
          reward_percent: number
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          clicks?: number
          code?: string
          created_at?: string
          email: string
          enabled?: boolean
          reward_percent?: number
          user_id?: string | null
        }
        Update: {
          clicks?: number
          code?: string
          created_at?: string
          email?: string
          enabled?: boolean
          reward_percent?: number
          user_id?: string | null
        }
        Relationships: []
      }
      scenario_music_tracks: {
        Row: {
          actual_from: string
          actual_until: string | null
          content_type: string
          created_at: string
          created_by: string | null
          enabled: boolean
          file_size: number
          id: string
          object_path: string
          title: string
        }
        ComputedFields: never
        Insert: {
          actual_from?: string
          actual_until?: string | null
          content_type?: string
          created_at?: string
          created_by?: string | null
          enabled?: boolean
          file_size?: number
          id?: string
          object_path: string
          title: string
        }
        Update: {
          actual_from?: string
          actual_until?: string | null
          content_type?: string
          created_at?: string
          created_by?: string | null
          enabled?: boolean
          file_size?: number
          id?: string
          object_path?: string
          title?: string
        }
        Relationships: []
      }
      scenario_samples: {
        Row: {
          attempts: number
          caption: string
          collected_at: string | null
          created_at: string
          hashtags: string[]
          id: string
          last_error: string | null
          paragraphs: string[]
          reel_code: string
          sheet_position: number | null
          status: string
          tags: string[]
          updated_at: string
          url: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          caption?: string
          collected_at?: string | null
          created_at?: string
          hashtags?: string[]
          id?: string
          last_error?: string | null
          paragraphs?: string[]
          reel_code: string
          sheet_position?: number | null
          status?: string
          tags?: string[]
          updated_at?: string
          url: string
        }
        Update: {
          attempts?: number
          caption?: string
          collected_at?: string | null
          created_at?: string
          hashtags?: string[]
          id?: string
          last_error?: string | null
          paragraphs?: string[]
          reel_code?: string
          sheet_position?: number | null
          status?: string
          tags?: string[]
          updated_at?: string
          url?: string
        }
        Relationships: []
      }
      social_accounts: {
        Row: {
          autopilot: boolean
          connected_at: string
          created_at: string
          id: string
          platform: string
          user_id: string
          username: string | null
          zernio_account_id: string
        }
        ComputedFields: never
        Insert: {
          autopilot?: boolean
          connected_at?: string
          created_at?: string
          id?: string
          platform: string
          user_id: string
          username?: string | null
          zernio_account_id: string
        }
        Update: {
          autopilot?: boolean
          connected_at?: string
          created_at?: string
          id?: string
          platform?: string
          user_id?: string
          username?: string | null
          zernio_account_id?: string
        }
        Relationships: []
      }
      telegram_link_codes: {
        Row: {
          code_hash: string
          created_at: string
          expires_at: string
          used_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          code_hash: string
          created_at?: string
          expires_at: string
          used_at?: string | null
          user_id: string
        }
        Update: {
          code_hash?: string
          created_at?: string
          expires_at?: string
          used_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      telegram_links: {
        Row: {
          blocked_at: string | null
          chat_id: number
          linked_at: string
          tg_first_name: string | null
          tg_user_id: number
          tg_username: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          blocked_at?: string | null
          chat_id: number
          linked_at?: string
          tg_first_name?: string | null
          tg_user_id: number
          tg_username?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          blocked_at?: string | null
          chat_id?: number
          linked_at?: string
          tg_first_name?: string | null
          tg_user_id?: number
          tg_username?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      telegram_outbox: {
        Row: {
          key: string
          sent_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          key: string
          sent_at?: string
          user_id: string
        }
        Update: {
          key?: string
          sent_at?: string
          user_id?: string
        }
        Relationships: []
      }
      telegram_updates: {
        Row: {
          received_at: string
          update_id: number
        }
        ComputedFields: never
        Insert: {
          received_at?: string
          update_id: number
        }
        Update: {
          received_at?: string
          update_id?: number
        }
        Relationships: []
      }
      user_backings: {
        Row: {
          autopilot_batch_id: string | null
          autopilot_broken: boolean
          autopilot_error: string | null
          autopilot_lang: string | null
          autopilot_started_at: string | null
          autopilot_status: string | null
          content_type: string
          created_at: string
          file_name: string
          file_size: number
          id: string
          last_used_at: string | null
          object_path: string
          poster_path: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          autopilot_batch_id?: string | null
          autopilot_broken?: boolean
          autopilot_error?: string | null
          autopilot_lang?: string | null
          autopilot_started_at?: string | null
          autopilot_status?: string | null
          content_type: string
          created_at?: string
          file_name: string
          file_size: number
          id?: string
          last_used_at?: string | null
          object_path: string
          poster_path?: string | null
          user_id: string
        }
        Update: {
          autopilot_batch_id?: string | null
          autopilot_broken?: boolean
          autopilot_error?: string | null
          autopilot_lang?: string | null
          autopilot_started_at?: string | null
          autopilot_status?: string | null
          content_type?: string
          created_at?: string
          file_name?: string
          file_size?: number
          id?: string
          last_used_at?: string | null
          object_path?: string
          poster_path?: string | null
          user_id?: string
        }
        Relationships: []
      }
      user_features: {
        Row: {
          created_at: string
          is_admin: boolean
          reach_reels: boolean
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          is_admin?: boolean
          reach_reels?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          is_admin?: boolean
          reach_reels?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      video_cut_clips: {
        Row: {
          caption: string
          created_at: string
          end_sec: number
          id: string
          job_id: string
          object_path: string
          output_id: string | null
          selected: boolean
          sequence: number
          start_sec: number
          transcript: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          caption: string
          created_at?: string
          end_sec: number
          id?: string
          job_id: string
          object_path: string
          output_id?: string | null
          selected?: boolean
          sequence: number
          start_sec: number
          transcript?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          caption?: string
          created_at?: string
          end_sec?: number
          id?: string
          job_id?: string
          object_path?: string
          output_id?: string | null
          selected?: boolean
          sequence?: number
          start_sec?: number
          transcript?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "video_cut_clips_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "video_cut_jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "video_cut_clips_output_id_fkey"
            columns: ["output_id"]
            isOneToOne: false
            referencedRelation: "reel_batch_outputs"
            referencedColumns: ["id"]
          },
        ]
      }
      video_cut_jobs: {
        Row: {
          attempts: number
          batch_id: string | null
          claimed_at: string | null
          created_at: string
          duration_sec: number | null
          error: string | null
          finished_at: string | null
          id: string
          source_url: string
          stats: NonNullable<Json>
          status: string
          title: string | null
          user_id: string
          video_id: string | null
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          batch_id?: string | null
          claimed_at?: string | null
          created_at?: string
          duration_sec?: number | null
          error?: string | null
          finished_at?: string | null
          id?: string
          source_url: string
          stats?: NonNullable<Json>
          status?: string
          title?: string | null
          user_id: string
          video_id?: string | null
        }
        Update: {
          attempts?: number
          batch_id?: string | null
          claimed_at?: string | null
          created_at?: string
          duration_sec?: number | null
          error?: string | null
          finished_at?: string | null
          id?: string
          source_url?: string
          stats?: NonNullable<Json>
          status?: string
          title?: string | null
          user_id?: string
          video_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "video_cut_jobs_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "reel_batches"
            referencedColumns: ["id"]
          },
        ]
      }
      workshop_drafts: {
        Row: {
          autofill_done: boolean
          batch_id: string | null
          built_at: string | null
          caption: string
          code_word: string
          code_word_reward: string
          content_type: string
          created_at: string
          file_name: string
          file_size: number
          hook_text: string
          id: string
          last_error: string | null
          object_path: string
          reel_style: string
          status: string
          text_style: Json | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          autofill_done?: boolean
          batch_id?: string | null
          built_at?: string | null
          caption?: string
          code_word?: string
          code_word_reward?: string
          content_type: string
          created_at?: string
          file_name: string
          file_size: number
          hook_text?: string
          id?: string
          last_error?: string | null
          object_path: string
          reel_style?: string
          status?: string
          text_style?: Json | null
          updated_at?: string
          user_id: string
        }
        Update: {
          autofill_done?: boolean
          batch_id?: string | null
          built_at?: string | null
          caption?: string
          code_word?: string
          code_word_reward?: string
          content_type?: string
          created_at?: string
          file_name?: string
          file_size?: number
          hook_text?: string
          id?: string
          last_error?: string | null
          object_path?: string
          reel_style?: string
          status?: string
          text_style?: Json | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workshop_drafts_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "reel_batches"
            referencedColumns: ["id"]
          },
        ]
      }
      zernio_user_keys: {
        Row: {
          created_at: string
          last4: string
          updated_at: string
          user_id: string
          vault_secret_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          last4: string
          updated_at?: string
          user_id: string
          vault_secret_id: string
        }
        Update: {
          created_at?: string
          last4?: string
          updated_at?: string
          user_id?: string
          vault_secret_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      reserve_verified_backings_checkout: {
        Args: {
          p_id: string; p_user_id: string; p_email: string; p_product_id: string
          p_offer_id: string; p_product_name: string; p_offer_name: string
        }
        Returns: string
      }
      apply_verified_backings_event: {
        Args: {
          p_checkout_id: string; p_contract_id: string; p_event_kind: string; p_event_at: string; p_expires_at: string
        }
        Returns: string
      }

      reserve_yapping_recording: {
        Args: { p_user_id: string; p_recording_id: string; p_mime_type: string; p_byte_size: number }
        Returns: string
      }
      commit_yapping_recording: {
        Args: { p_user_id: string; p_recording_id: string }
        Returns: string
      }

      _autopilot_conditions: { Args: { p_user: string }; Returns: boolean }
      apply_lava_addon: {
        Args: {
          p_by_offer: boolean
          p_contract_id: string
          p_contract_ids: string[]
          p_currency: string
          p_email: string
          p_event_at: string
          p_expires_at: string
          p_status: string
        }
        Returns: string
      }
      apply_lava_subscription: {
        Args: {
          p_contract_id: string
          p_email: string
          p_event_at: string
          p_expires_at: string
          p_status: string
        }
        Returns: string
      }
      autopilot_unlocked: { Args: { p_user: string }; Returns: boolean }
      claim_reach_analysis: {
        Args: Record<PropertyKey, never>
        Returns: {
          analyzed_at: string | null
          audio_path: string | null
          created_at: string
          cut_frame: number | null
          cut_point_sec: number | null
          duration_sec: number | null
          error: string | null
          fps: number | null
          head_path: string | null
          height: number | null
          hook_duration_sec: number | null
          hook_type: string | null
          id: string
          insert_end_sec: number | null
          insert_position: string | null
          insert_start_sec: number | null
          manual_layers: Json | null
          origin: string
          owner_user_id: string | null
          preview_path: string | null
          source_key: string
          source_path: string | null
          source_url: string | null
          status: string
          tail_path: string | null
          width: number | null
        }[]
        SetofOptions: {
          from: "*"
          to: "reach_templates"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_reel_batch: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          user_id: string
        }[]
      }
      claim_referral: { Args: { p_code: string }; Returns: string }
      claim_telegram_link_code: {
        Args: {
          p_chat_id: number
          p_code_hash: string
          p_tg_first_name: string
          p_tg_user_id: number
          p_tg_username: string
        }
        Returns: string
      }
      claim_video_cut_job: {
        Args: Record<PropertyKey, never>
        Returns: {
          attempts: number
          batch_id: string | null
          claimed_at: string | null
          created_at: string
          duration_sec: number | null
          error: string | null
          finished_at: string | null
          id: string
          source_url: string
          stats: NonNullable<Json>
          status: string
          title: string | null
          user_id: string
          video_id: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "video_cut_jobs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      complete_reel_batch: {
        Args: { p_batch_id: string; p_outputs: Json }
        Returns: boolean
      }
      demo_counted_video_count: { Args: { p_user_id: string }; Returns: number }
      enable_account_addons: { Args: { p_offer_id: string }; Returns: number }
      ensure_referrer: { Args: { p_uid: string }; Returns: string }
      get_maintenance_status: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      grandfather_account_addons: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      mcp_authenticate: {
        Args: { p_key_hash: string; p_limit: number; p_window_seconds: number }
        Returns: {
          allowed: boolean
          key_id: string
          user_id: string
        }[]
      }
      mcp_authenticate_token: {
        Args: {
          p_limit: number
          p_token_hash: string
          p_window_seconds: number
        }
        Returns: {
          allowed: boolean
          key_id: string
          user_id: string
        }[]
      }
      oki_local_voice_config: {
        Args: Record<PropertyKey, never>
        Returns: {
          token: string
          url: string
        }[]
      }
      oki_local_voice_set_url: { Args: { p_url: string }; Returns: undefined }
      record_referral_first_payment: {
        Args: {
          p_amount: number
          p_currency: string
          p_email: string
          p_event_type: string
          p_hold_days: number
          p_is_test?: boolean
          p_max_day: number
          p_max_month: number
          p_min_amount: number
          p_paid_at: string
          p_payment_id: string
          p_payment_window_days: number
          p_percent: number
        }
        Returns: string
      }
      referral_touch_fingerprint: {
        Args: { p_device_hash: string; p_ip_hash: string; p_uid: string }
        Returns: undefined
      }
      referral_summary_v2: {
        Args: { p_uid: string }
        Returns: {
          available: number
          clicks: number
          code: string
          earned: number
          hold: number
          invited: number
          paid: number
          reversed: number
          review: number
          reward_percent: number
        }[]
      }
      referral_history_v2: {
        Args: { p_uid: string }
        Returns: {
          amount: number
          created_at: string
          currency: string
          friend: string
          hold_until: string
          payment_amount: number
          status: string
        }[]
      }
      claim_referral_v2: {
        Args: {
          p_code: string
          p_device_hash: string
          p_ip_hash: string
          p_max_age_days: number
          p_max_per_device: number
          p_max_per_ip: number
          p_max_per_referrer: number
          p_uid: string
        }
        Returns: string
      }
      track_referral_click_v2: {
        Args: { p_code: string; p_ip_hash: string; p_max_per_hour: number }
        Returns: boolean
      }
      referral_history: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          currency: string
          event_type: string
          friend: string
          payment_amount: number
          reward_amount: number
        }[]
      }
      referral_summary: {
        Args: Record<PropertyKey, never>
        Returns: {
          balance: number
          clicks: number
          code: string
          currency: string
          earned: number
          invited: number
          paid: number
          reward_percent: number
        }[]
      }
      set_maintenance: {
        Args: { p_enabled: boolean; p_message?: string }
        Returns: Json
      }
      set_profile_autopilot_music: {
        Args: {
          p_artist: string
          p_audio_id: string
          p_keep_video_sound: boolean
          p_mode: string
          p_title: string
        }
        Returns: undefined
      }
      set_profile_autopilot_reel_type: {
        Args: { p_type: string }
        Returns: undefined
      }
      set_profile_brief: {
        Args: {
          p_about: string
          p_audience: string
          p_notes: string[]
          p_product: string
          p_site_url: string
          p_tone: string
        }
        Returns: undefined
      }
      set_profile_brief_as: {
        Args: {
          p_about: string
          p_audience: string
          p_notes: string[]
          p_product: string
          p_site_url: string
          p_tone: string
          p_user_id: string
        }
        Returns: undefined
      }
      set_profile_code_word: {
        Args: { p_code_word: string }
        Returns: undefined
      }
      set_profile_code_word_mode: {
        Args: { p_mode: string }
        Returns: undefined
      }
      set_profile_code_word_reward: {
        Args: { p_reward: string }
        Returns: undefined
      }
      set_profile_gallery_autopilot: {
        Args: { p_enabled: boolean }
        Returns: undefined
      }
      set_profile_identity: {
        Args: {
          p_first_name: string
          p_last_name: string
          p_social_links: string[]
        }
        Returns: undefined
      }
      set_profile_instagram_reels_mode: {
        Args: { p_graduation: string; p_mode: string }
        Returns: undefined
      }
      set_profile_niche: {
        Args: { p_niche: string; p_subtype?: string }
        Returns: undefined
      }
      set_profile_niche_as: {
        Args: { p_niche: string; p_subtype?: string; p_user_id: string }
        Returns: undefined
      }
      set_profile_oki_act_without_asking: {
        Args: { p_enabled: boolean }
        Returns: undefined
      }
      set_profile_posting_slots: {
        Args: { p_slots: string[] }
        Returns: undefined
      }
      track_referral_click: { Args: { p_code: string }; Returns: boolean }
      zernio_key_delete: { Args: { p_user: string }; Returns: boolean }
      zernio_key_get: { Args: { p_user: string }; Returns: string }
      zernio_key_set: {
        Args: { p_key: string; p_user: string }
        Returns: string
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
