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
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      accounts: {
        Row: {
          balance: number
          created_at: string
          icon: string | null
          id: string
          name: string
          payouts: number
          status: string | null
          type: string
          updated_at: string
          user_id: string
        }
        Insert: {
          balance?: number
          created_at?: string
          icon?: string | null
          id?: string
          name: string
          payouts?: number
          status?: string | null
          type?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          balance?: number
          created_at?: string
          icon?: string | null
          id?: string
          name?: string
          payouts?: number
          status?: string | null
          type?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      analyses: {
        Row: {
          bias: string | null
          created_at: string
          day: string
          id: string
          name: string
          notes: string
          result: string
          status: string
          updated_at: string
          user_id: string
        }
        Insert: {
          bias?: string | null
          created_at?: string
          day?: string
          id?: string
          name?: string
          notes?: string
          result?: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          bias?: string | null
          created_at?: string
          day?: string
          id?: string
          name?: string
          notes?: string
          result?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      analysis_shots: {
        Row: {
          analysis_id: string
          caption: string
          created_at: string
          id: string
          image: string | null
          position: number
          user_id: string
        }
        Insert: {
          analysis_id: string
          caption?: string
          created_at?: string
          id?: string
          image?: string | null
          position?: number
          user_id: string
        }
        Update: {
          analysis_id?: string
          caption?: string
          created_at?: string
          id?: string
          image?: string | null
          position?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "analysis_shots_analysis_id_fkey"
            columns: ["analysis_id"]
            isOneToOne: false
            referencedRelation: "analyses"
            referencedColumns: ["id"]
          },
        ]
      }
      discipline_rules: {
        Row: {
          active: boolean
          created_at: string
          id: string
          is_critical: boolean
          label: string
          sort_order: number
          updated_at: string
          user_id: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          is_critical?: boolean
          label: string
          sort_order?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          is_critical?: boolean
          label?: string
          sort_order?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      period_reviews: {
        Row: {
          created_at: string
          id: string
          lessons: string
          mistakes: string
          mood: string | null
          period_start: string
          period_type: string
          plan: string
          rating: number | null
          updated_at: string
          user_id: string
          went_well: string
        }
        Insert: {
          created_at?: string
          id?: string
          lessons?: string
          mistakes?: string
          mood?: string | null
          period_start: string
          period_type: string
          plan?: string
          rating?: number | null
          updated_at?: string
          user_id: string
          went_well?: string
        }
        Update: {
          created_at?: string
          id?: string
          lessons?: string
          mistakes?: string
          mood?: string | null
          period_start?: string
          period_type?: string
          plan?: string
          rating?: number | null
          updated_at?: string
          user_id?: string
          went_well?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          banned_at: string | null
          banned_reason: string | null
          created_at: string
          email: string | null
          full_name: string | null
          has_used_trial: boolean
          id: string
          is_banned: boolean
          journaling_preference: string | null
          pro_access_until: string | null
          subscription_tier: string
          updated_at: string
          username: string | null
        }
        Insert: {
          avatar_url?: string | null
          banned_at?: string | null
          banned_reason?: string | null
          created_at?: string
          email?: string | null
          full_name?: string | null
          has_used_trial?: boolean
          id: string
          is_banned?: boolean
          journaling_preference?: string | null
          pro_access_until?: string | null
          subscription_tier?: string
          updated_at?: string
          username?: string | null
        }
        Update: {
          avatar_url?: string | null
          banned_at?: string | null
          banned_reason?: string | null
          created_at?: string
          email?: string | null
          full_name?: string | null
          has_used_trial?: boolean
          id?: string
          is_banned?: boolean
          journaling_preference?: string | null
          pro_access_until?: string | null
          subscription_tier?: string
          updated_at?: string
          username?: string | null
        }
        Relationships: []
      }
      review_entries: {
        Row: {
          bias: string | null
          created_at: string
          has_result_image: boolean | null
          id: string
          image: string | null
          outcome: string
          period_start: string
          period_type: string
          prediction: string
          result: string
          result_image: string | null
          title: string
          updated_at: string
          user_id: string
        }
        Insert: {
          bias?: string | null
          created_at?: string
          has_result_image?: boolean | null
          id?: string
          image?: string | null
          outcome?: string
          period_start: string
          period_type: string
          prediction?: string
          result?: string
          result_image?: string | null
          title?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          bias?: string | null
          created_at?: string
          has_result_image?: boolean | null
          id?: string
          image?: string | null
          outcome?: string
          period_start?: string
          period_type?: string
          prediction?: string
          result?: string
          result_image?: string | null
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      subscriptions: {
        Row: {
          cancel_at_period_end: boolean | null
          created_at: string
          current_period_end: string | null
          current_period_start: string | null
          environment: string
          id: string
          next_billed_at: string | null
          paddle_customer_id: string
          paddle_subscription_id: string
          price_id: string
          product_id: string
          status: string
          updated_at: string
          user_id: string
        }
        Insert: {
          cancel_at_period_end?: boolean | null
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string | null
          environment?: string
          id?: string
          next_billed_at?: string | null
          paddle_customer_id: string
          paddle_subscription_id: string
          price_id: string
          product_id: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          cancel_at_period_end?: boolean | null
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string | null
          environment?: string
          id?: string
          next_billed_at?: string | null
          paddle_customer_id?: string
          paddle_subscription_id?: string
          price_id?: string
          product_id?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      theme_preferences: {
        Row: {
          app_gradient: boolean
          bg_ascent: string
          bg_color: string
          bg_descent: string
          btn_accent: string
          created_at: string
          glow_intensity: number
          metric_accent: string
          neg_color: string
          neon_glow: boolean
          show_grid: boolean
          text_color: string
          ui_accent: string
          updated_at: string
          user_id: string
        }
        Insert: {
          app_gradient?: boolean
          bg_ascent?: string
          bg_color?: string
          bg_descent?: string
          btn_accent?: string
          created_at?: string
          glow_intensity?: number
          metric_accent?: string
          neg_color?: string
          neon_glow?: boolean
          show_grid?: boolean
          text_color?: string
          ui_accent?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          app_gradient?: boolean
          bg_ascent?: string
          bg_color?: string
          bg_descent?: string
          btn_accent?: string
          created_at?: string
          glow_intensity?: number
          metric_accent?: string
          neg_color?: string
          neon_glow?: boolean
          show_grid?: boolean
          text_color?: string
          ui_accent?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      theme_presets: {
        Row: {
          created_at: string
          id: string
          name: string
          prefs: Json
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          prefs: Json
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          prefs?: Json
          user_id?: string
        }
        Relationships: []
      }
      trade_reviews: {
        Row: {
          broken_rule_ids: string[]
          compliant: boolean
          created_at: string
          followed_rule_ids: string[]
          id: string
          reflection: string | null
          trade_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          broken_rule_ids?: string[]
          compliant?: boolean
          created_at?: string
          followed_rule_ids?: string[]
          id?: string
          reflection?: string | null
          trade_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          broken_rule_ids?: string[]
          compliant?: boolean
          created_at?: string
          followed_rule_ids?: string[]
          id?: string
          reflection?: string | null
          trade_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      trades: {
        Row: {
          account_id: string | null
          chart_image: string | null
          chart_images: string[]
          chart_url: string | null
          confluences: string[] | null
          copy_of: string | null
          created_at: string
          datetime: string
          direction: string
          emotion: string | null
          entry_price: number | null
          entry_time: string | null
          exit_price: number | null
          exit_time: string | null
          id: string
          narrative_correct: boolean | null
          news: boolean | null
          notes: string | null
          psych_tags: string[] | null
          quantity: number | null
          returned: number
          risked: number
          rr: number | null
          session: string | null
          status: string
          ticker: string
          updated_at: string
          user_id: string
        }
        Insert: {
          account_id?: string | null
          chart_image?: string | null
          chart_images?: string[]
          chart_url?: string | null
          confluences?: string[] | null
          copy_of?: string | null
          created_at?: string
          datetime?: string
          direction: string
          emotion?: string | null
          entry_price?: number | null
          entry_time?: string | null
          exit_price?: number | null
          exit_time?: string | null
          id?: string
          narrative_correct?: boolean | null
          news?: boolean | null
          notes?: string | null
          psych_tags?: string[] | null
          quantity?: number | null
          returned?: number
          risked?: number
          rr?: number | null
          session?: string | null
          status: string
          ticker: string
          updated_at?: string
          user_id: string
        }
        Update: {
          account_id?: string | null
          chart_image?: string | null
          chart_images?: string[]
          chart_url?: string | null
          confluences?: string[] | null
          copy_of?: string | null
          created_at?: string
          datetime?: string
          direction?: string
          emotion?: string | null
          entry_price?: number | null
          entry_time?: string | null
          exit_price?: number | null
          exit_time?: string | null
          id?: string
          narrative_correct?: boolean | null
          news?: boolean | null
          notes?: string | null
          psych_tags?: string[] | null
          quantity?: number | null
          returned?: number
          risked?: number
          rr?: number | null
          session?: string | null
          status?: string
          ticker?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trades_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "accounts"
            referencedColumns: ["id"]
          },
        ]
      }
      trading_goals: {
        Row: {
          auto_track: boolean
          category: string | null
          created_at: string
          description: string | null
          goal_type: string
          icon: string | null
          id: string
          manual_progress: number | null
          target: number
          timeframe: string
          title: string
          updated_at: string
          user_id: string
        }
        Insert: {
          auto_track?: boolean
          category?: string | null
          created_at?: string
          description?: string | null
          goal_type: string
          icon?: string | null
          id?: string
          manual_progress?: number | null
          target?: number
          timeframe?: string
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          auto_track?: boolean
          category?: string | null
          created_at?: string
          description?: string | null
          goal_type?: string
          icon?: string | null
          id?: string
          manual_progress?: number | null
          target?: number
          timeframe?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_kv: {
        Row: {
          key: string
          updated_at: string
          user_id: string
          value: string
        }
        Insert: {
          key: string
          updated_at?: string
          user_id: string
          value: string
        }
        Update: {
          key?: string
          updated_at?: string
          user_id?: string
          value?: string
        }
        Relationships: []
      }
      user_onboarding: {
        Row: {
          completed_at: string | null
          created_at: string
          current_step: number
          discovery_source: string | null
          experience_level: string | null
          goals: string[]
          markets: string[]
          onboarding_completed: boolean
          platforms: string[]
          skipped: boolean
          updated_at: string
          user_id: string
        }
        Insert: {
          completed_at?: string | null
          created_at?: string
          current_step?: number
          discovery_source?: string | null
          experience_level?: string | null
          goals?: string[]
          markets?: string[]
          onboarding_completed?: boolean
          platforms?: string[]
          skipped?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          current_step?: number
          discovery_source?: string | null
          experience_level?: string | null
          goals?: string[]
          markets?: string[]
          onboarding_completed?: boolean
          platforms?: string[]
          skipped?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      whitelist_allowed_pro: {
        Row: {
          created_at: string
          email: string
          granted_by: string | null
          id: string
          redeemed_at: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          email: string
          granted_by?: string | null
          id?: string
          redeemed_at?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string
          granted_by?: string | null
          id?: string
          redeemed_at?: string | null
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_grant_lifetime_pro: { Args: { _email: string }; Returns: Json }
      has_active_subscription: {
        Args: { check_env?: string; user_uuid: string }
        Returns: boolean
      }
      has_app_access: { Args: { uid: string }; Returns: boolean }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "admin" | "user"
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
    Enums: {
      app_role: ["admin", "user"],
    },
  },
} as const
