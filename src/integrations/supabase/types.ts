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
      profiles: {
        Row: {
          about: string | null
          brief_audience: string | null
          brief_notes: string[] | null
          brief_product: string | null
          brief_tone: string | null
          code_word: string | null
          code_word_mode: string
          instagram_connected_at: string | null
          instagram_username: string | null
          lava_contract_id: string | null
          lava_event_at: string | null
          niche: string | null
          posting_slots: string[] | null
          site_url: string | null
          subscription_expires_at: string | null
          subscription_status: string
          user_id: string
          zernio_account_id: string | null
          zernio_profile_id: string | null
        }
        Insert: {
          about?: string | null
          brief_audience?: string | null
          brief_notes?: string[] | null
          brief_product?: string | null
          brief_tone?: string | null
          code_word?: string | null
          code_word_mode?: string
          instagram_connected_at?: string | null
          instagram_username?: string | null
          lava_contract_id?: string | null
          lava_event_at?: string | null
          niche?: string | null
          posting_slots?: string[] | null
          site_url?: string | null
          subscription_expires_at?: string | null
          subscription_status?: string
          user_id: string
          zernio_account_id?: string | null
          zernio_profile_id?: string | null
        }
        Update: {
          about?: string | null
          brief_audience?: string | null
          brief_notes?: string[] | null
          brief_product?: string | null
          brief_tone?: string | null
          code_word?: string | null
          code_word_mode?: string
          instagram_connected_at?: string | null
          instagram_username?: string | null
          lava_contract_id?: string | null
          lava_event_at?: string | null
          niche?: string | null
          posting_slots?: string[] | null
          site_url?: string | null
          subscription_expires_at?: string | null
          subscription_status?: string
          user_id?: string
          zernio_account_id?: string | null
          zernio_profile_id?: string | null
        }
        Relationships: []
      }
      reel_batch_assets: {
        Row: {
          batch_id: string
          code_word: string | null
          content_type: string
          created_at: string
          file_name: string
          file_size: number
          hook_text: string | null
          id: string
          kind: string | null
          object_path: string
        }
        Insert: {
          batch_id: string
          code_word?: string | null
          content_type: string
          created_at?: string
          file_name: string
          file_size: number
          hook_text?: string | null
          id?: string
          kind?: string | null
          object_path: string
        }
        Update: {
          batch_id?: string
          code_word?: string | null
          content_type?: string
          created_at?: string
          file_name?: string
          file_size?: number
          hook_text?: string | null
          id?: string
          kind?: string | null
          object_path?: string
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
          batch_id: string
          created_at: string
          hook_text: string
          id: string
          object_path: string
          publish_status: string
          scheduled_for: string | null
          sequence: number
          zernio_post_id: string | null
        }
        Insert: {
          batch_id: string
          created_at?: string
          hook_text: string
          id?: string
          object_path: string
          publish_status?: string
          scheduled_for?: string | null
          sequence: number
          zernio_post_id?: string | null
        }
        Update: {
          batch_id?: string
          created_at?: string
          hook_text?: string
          id?: string
          object_path?: string
          publish_status?: string
          scheduled_for?: string | null
          sequence?: number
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
          lang: string
          niche: string | null
          source_count: number
          status: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          lang?: string
          niche?: string | null
          source_count: number
          status?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          lang?: string
          niche?: string | null
          source_count?: number
          status?: string
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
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
      claim_reel_batch: {
        Args: never
        Returns: {
          id: string
          user_id: string
        }[]
      }
      complete_reel_batch: {
        Args: { p_batch_id: string; p_outputs: Json }
        Returns: boolean
      }
      demo_counted_video_count: { Args: { p_user_id: string }; Returns: number }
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
      set_profile_code_word: {
        Args: { p_code_word: string }
        Returns: undefined
      }
      set_profile_code_word_mode: {
        Args: { p_mode: string }
        Returns: undefined
      }
      set_profile_niche: { Args: { p_niche: string }; Returns: undefined }
      set_profile_posting_slots: {
        Args: { p_slots: string[] | null }
        Returns: undefined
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
