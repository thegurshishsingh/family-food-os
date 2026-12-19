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
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      analytics_events: {
        Row: {
          created_at: string
          event_name: string
          id: string
          properties: NonNullable<Json>
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_name: string
          id?: string
          properties?: NonNullable<Json>
          user_id: string
        }
        Update: {
          created_at?: string
          event_name?: string
          id?: string
          properties?: NonNullable<Json>
          user_id?: string
        }
        Relationships: []
      }
      billing_customers: {
        Row: {
          created_at: string
          environment: string
          stripe_customer_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          environment: string
          stripe_customer_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          environment?: string
          stripe_customer_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      billing_email_claims: {
        Row: {
          created_at: string
          idempotency_key: string
          template_name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          idempotency_key: string
          template_name: string
        }
        Update: {
          created_at?: string
          idempotency_key?: string
          template_name?: string
        }
        Relationships: []
      }
      cached_recommendations: {
        Row: {
          created_at: string
          household_id: string
          id: string
          plan_count: number
          recommendations: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          household_id: string
          id?: string
          plan_count?: number
          recommendations?: NonNullable<Json>
        }
        Update: {
          created_at?: string
          household_id?: string
          id?: string
          plan_count?: number
          recommendations?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "cached_recommendations_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: true
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      carried_meals: {
        Row: {
          calories: number | null
          carbs_g: number | null
          created_at: string
          cuisine_type: string | null
          fat_g: number | null
          fiber_g: number | null
          household_id: string
          id: string
          ingredients: Json | null
          instructions: string[] | null
          meal_description: string | null
          meal_name: string
          notes: string | null
          prep_time_minutes: number | null
          protein_g: number | null
          source_plan_id: string | null
          used_in_plan_id: string | null
        }
        ComputedFields: never
        Insert: {
          calories?: number | null
          carbs_g?: number | null
          created_at?: string
          cuisine_type?: string | null
          fat_g?: number | null
          fiber_g?: number | null
          household_id: string
          id?: string
          ingredients?: Json | null
          instructions?: string[] | null
          meal_description?: string | null
          meal_name: string
          notes?: string | null
          prep_time_minutes?: number | null
          protein_g?: number | null
          source_plan_id?: string | null
          used_in_plan_id?: string | null
        }
        Update: {
          calories?: number | null
          carbs_g?: number | null
          created_at?: string
          cuisine_type?: string | null
          fat_g?: number | null
          fiber_g?: number | null
          household_id?: string
          id?: string
          ingredients?: Json | null
          instructions?: string[] | null
          meal_description?: string | null
          meal_name?: string
          notes?: string | null
          prep_time_minutes?: number | null
          protein_g?: number | null
          source_plan_id?: string | null
          used_in_plan_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "carried_meals_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "carried_meals_source_plan_id_fkey"
            columns: ["source_plan_id"]
            isOneToOne: false
            referencedRelation: "weekly_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "carried_meals_used_in_plan_id_fkey"
            columns: ["used_in_plan_id"]
            isOneToOne: false
            referencedRelation: "weekly_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      email_send_log: {
        Row: {
          created_at: string
          error_message: string | null
          id: string
          message_id: string | null
          metadata: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        Update: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email?: string
          status?: string
          template_name?: string
        }
        Relationships: []
      }
      email_send_state: {
        Row: {
          auth_email_ttl_minutes: number
          batch_size: number
          id: number
          retry_after_until: string | null
          send_delay_ms: number
          transactional_email_ttl_minutes: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Update: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Relationships: []
      }
      email_unsubscribe_tokens: {
        Row: {
          created_at: string
          email: string
          id: string
          token: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          token: string
          used_at?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          token?: string
          used_at?: string | null
        }
        Relationships: []
      }
      evening_checkins: {
        Row: {
          created_at: string
          effort_level: string | null
          household_id: string
          id: string
          outcome: string | null
          plan_date: string | null
          plan_day_id: string
          tags: string[]
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          effort_level?: string | null
          household_id: string
          id?: string
          outcome?: string | null
          plan_date?: string | null
          plan_day_id: string
          tags?: string[]
        }
        Update: {
          created_at?: string
          effort_level?: string | null
          household_id?: string
          id?: string
          outcome?: string | null
          plan_date?: string | null
          plan_day_id?: string
          tags?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "evening_checkins_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "evening_checkins_plan_day_id_fkey"
            columns: ["plan_day_id"]
            isOneToOne: true
            referencedRelation: "plan_days"
            referencedColumns: ["id"]
          },
        ]
      }
      ffos_ai_usage: {
        Row: {
          active_token: string | null
          active_until: string | null
          plans: number
          quota_day: string
          recommendations: number
          swaps: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          active_token?: string | null
          active_until?: string | null
          plans?: number
          quota_day: string
          recommendations?: number
          swaps?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          active_token?: string | null
          active_until?: string | null
          plans?: number
          quota_day?: string
          recommendations?: number
          swaps?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      gift_purchases: {
        Row: {
          amount_cents: number
          buyer_email: string | null
          buyer_emailed_at: string | null
          buyer_name: string
          code: string | null
          created_at: string
          deliver_at: string
          environment: string
          id: string
          message: string | null
          months: number
          package_id: string
          recipient_email: string
          recipient_emailed_at: string | null
          recipient_name: string
          redeemed_at: string | null
          redeemed_by: string | null
          status: string
          stripe_checkout_session_id: string | null
          stripe_payment_intent_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          buyer_email?: string | null
          buyer_emailed_at?: string | null
          buyer_name: string
          code?: string | null
          created_at?: string
          deliver_at: string
          environment: string
          id?: string
          message?: string | null
          months: number
          package_id: string
          recipient_email: string
          recipient_emailed_at?: string | null
          recipient_name: string
          redeemed_at?: string | null
          redeemed_by?: string | null
          status?: string
          stripe_checkout_session_id?: string | null
          stripe_payment_intent_id?: string | null
        }
        Update: {
          amount_cents?: number
          buyer_email?: string | null
          buyer_emailed_at?: string | null
          buyer_name?: string
          code?: string | null
          created_at?: string
          deliver_at?: string
          environment?: string
          id?: string
          message?: string | null
          months?: number
          package_id?: string
          recipient_email?: string
          recipient_emailed_at?: string | null
          recipient_name?: string
          redeemed_at?: string | null
          redeemed_by?: string | null
          status?: string
          stripe_checkout_session_id?: string | null
          stripe_payment_intent_id?: string | null
        }
        Relationships: []
      }
      gift_redemptions: {
        Row: {
          access_ends_at: string
          access_starts_at: string
          created_at: string
          ending_reminder_sent_at: string | null
          environment: string
          gift_id: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          access_ends_at: string
          access_starts_at: string
          created_at?: string
          ending_reminder_sent_at?: string | null
          environment: string
          gift_id: string
          id?: string
          user_id: string
        }
        Update: {
          access_ends_at?: string
          access_starts_at?: string
          created_at?: string
          ending_reminder_sent_at?: string | null
          environment?: string
          gift_id?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "gift_redemptions_gift_id_fkey"
            columns: ["gift_id"]
            isOneToOne: true
            referencedRelation: "gift_purchases"
            referencedColumns: ["id"]
          },
        ]
      }
      grocery_items: {
        Row: {
          category: string
          created_at: string
          id: string
          is_checked: boolean | null
          is_staple: boolean | null
          item_name: string
          plan_id: string
          quantity: string | null
          source: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          created_at?: string
          id?: string
          is_checked?: boolean | null
          is_staple?: boolean | null
          item_name: string
          plan_id: string
          quantity?: string | null
          source?: string
        }
        Update: {
          category?: string
          created_at?: string
          id?: string
          is_checked?: boolean | null
          is_staple?: boolean | null
          item_name?: string
          plan_id?: string
          quantity?: string | null
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "grocery_items_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "weekly_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      household_preferences: {
        Row: {
          allergies: string[] | null
          cooking_time_tolerance: string | null
          created_at: string
          cuisines_disliked: string[] | null
          cuisines_liked: string[] | null
          delivery_preference: string | null
          dietary_preferences: string[] | null
          foods_to_avoid: string[] | null
          grocery_store: string | null
          health_goal: string | null
          household_id: string
          id: string
          plan_preference: string | null
          preferred_takeout_frequency: number | null
          updated_at: string
          weekly_grocery_budget: number | null
        }
        ComputedFields: never
        Insert: {
          allergies?: string[] | null
          cooking_time_tolerance?: string | null
          created_at?: string
          cuisines_disliked?: string[] | null
          cuisines_liked?: string[] | null
          delivery_preference?: string | null
          dietary_preferences?: string[] | null
          foods_to_avoid?: string[] | null
          grocery_store?: string | null
          health_goal?: string | null
          household_id: string
          id?: string
          plan_preference?: string | null
          preferred_takeout_frequency?: number | null
          updated_at?: string
          weekly_grocery_budget?: number | null
        }
        Update: {
          allergies?: string[] | null
          cooking_time_tolerance?: string | null
          created_at?: string
          cuisines_disliked?: string[] | null
          cuisines_liked?: string[] | null
          delivery_preference?: string | null
          dietary_preferences?: string[] | null
          foods_to_avoid?: string[] | null
          grocery_store?: string | null
          health_goal?: string | null
          household_id?: string
          id?: string
          plan_preference?: string | null
          preferred_takeout_frequency?: number | null
          updated_at?: string
          weekly_grocery_budget?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "household_preferences_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: true
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      households: {
        Row: {
          child_age_bands: string[] | null
          created_at: string
          id: string
          name: string
          num_adults: number
          num_children: number
          owner_id: string
          streak_freezes_available: number
          streak_freezes_used: number
          streak_last_freeze_date: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          child_age_bands?: string[] | null
          created_at?: string
          id?: string
          name?: string
          num_adults?: number
          num_children?: number
          owner_id: string
          streak_freezes_available?: number
          streak_freezes_used?: number
          streak_last_freeze_date?: string | null
          updated_at?: string
        }
        Update: {
          child_age_bands?: string[] | null
          created_at?: string
          id?: string
          name?: string
          num_adults?: number
          num_children?: number
          owner_id?: string
          streak_freezes_available?: number
          streak_freezes_used?: number
          streak_last_freeze_date?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      meal_feedback: {
        Row: {
          created_at: string
          feedback: Database["public"]["Enums"]["feedback_type"]
          household_id: string
          id: string
          meal_name: string
          notes: string | null
          plan_day_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          feedback: Database["public"]["Enums"]["feedback_type"]
          household_id: string
          id?: string
          meal_name: string
          notes?: string | null
          plan_day_id?: string | null
        }
        Update: {
          created_at?: string
          feedback?: Database["public"]["Enums"]["feedback_type"]
          household_id?: string
          id?: string
          meal_name?: string
          notes?: string | null
          plan_day_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "meal_feedback_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meal_feedback_plan_day_id_fkey"
            columns: ["plan_day_id"]
            isOneToOne: false
            referencedRelation: "plan_days"
            referencedColumns: ["id"]
          },
        ]
      }
      plan_days: {
        Row: {
          calories: number | null
          carbs_g: number | null
          created_at: string
          cuisine_type: string | null
          day_of_week: number
          fat_g: number | null
          fiber_g: number | null
          id: string
          ingredients: Json | null
          instructions: string[] | null
          is_locked: boolean | null
          leftover_source_day: number | null
          meal_description: string | null
          meal_mode: Database["public"]["Enums"]["meal_mode"]
          meal_name: string | null
          notes: string | null
          plan_id: string
          prep_time_minutes: number | null
          protein_g: number | null
          takeout_budget: number | null
          updated_at: string
          was_swapped: boolean
        }
        ComputedFields: never
        Insert: {
          calories?: number | null
          carbs_g?: number | null
          created_at?: string
          cuisine_type?: string | null
          day_of_week: number
          fat_g?: number | null
          fiber_g?: number | null
          id?: string
          ingredients?: Json | null
          instructions?: string[] | null
          is_locked?: boolean | null
          leftover_source_day?: number | null
          meal_description?: string | null
          meal_mode?: Database["public"]["Enums"]["meal_mode"]
          meal_name?: string | null
          notes?: string | null
          plan_id: string
          prep_time_minutes?: number | null
          protein_g?: number | null
          takeout_budget?: number | null
          updated_at?: string
          was_swapped?: boolean
        }
        Update: {
          calories?: number | null
          carbs_g?: number | null
          created_at?: string
          cuisine_type?: string | null
          day_of_week?: number
          fat_g?: number | null
          fiber_g?: number | null
          id?: string
          ingredients?: Json | null
          instructions?: string[] | null
          is_locked?: boolean | null
          leftover_source_day?: number | null
          meal_description?: string | null
          meal_mode?: Database["public"]["Enums"]["meal_mode"]
          meal_name?: string | null
          notes?: string | null
          plan_id?: string
          prep_time_minutes?: number | null
          protein_g?: number | null
          takeout_budget?: number | null
          updated_at?: string
          was_swapped?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "plan_days_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "weekly_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          display_name: string | null
          home_screen_setup_dismissed: boolean
          home_screen_setup_dismissed_at: string | null
          id: string
          is_study_family: boolean
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          home_screen_setup_dismissed?: boolean
          home_screen_setup_dismissed_at?: string | null
          id?: string
          is_study_family?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          home_screen_setup_dismissed?: boolean
          home_screen_setup_dismissed_at?: string | null
          id?: string
          is_study_family?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      push_notification_events: {
        Row: {
          app_version: string | null
          category: string
          device_id: string | null
          endpoint_host: string | null
          event_id: string
          event_type: string
          household_context: NonNullable<Json>
          id: string
          local_hour: number | null
          local_minute: number | null
          metadata: NonNullable<Json>
          occurred_at: string
          platform: string | null
          subscription_id: string | null
          user_id: string
          weekday: number | null
        }
        ComputedFields: never
        Insert: {
          app_version?: string | null
          category: string
          device_id?: string | null
          endpoint_host?: string | null
          event_id: string
          event_type: string
          household_context?: NonNullable<Json>
          id?: string
          local_hour?: number | null
          local_minute?: number | null
          metadata?: NonNullable<Json>
          occurred_at?: string
          platform?: string | null
          subscription_id?: string | null
          user_id: string
          weekday?: number | null
        }
        Update: {
          app_version?: string | null
          category?: string
          device_id?: string | null
          endpoint_host?: string | null
          event_id?: string
          event_type?: string
          household_context?: NonNullable<Json>
          id?: string
          local_hour?: number | null
          local_minute?: number | null
          metadata?: NonNullable<Json>
          occurred_at?: string
          platform?: string | null
          subscription_id?: string | null
          user_id?: string
          weekday?: number | null
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          app_version: string | null
          auth: string
          created_at: string
          device_id: string | null
          dinner_reveal_time: string
          enabled_dinner_reveal: boolean
          enabled_evening_checkin: boolean
          enabled_weekly_plan_ready: boolean
          endpoint: string
          evening_checkin_time: string
          id: string
          last_used_at: string | null
          p256dh: string
          platform: string
          timezone: string
          updated_at: string
          user_agent: string | null
          user_id: string
          weekly_plan_ready_days: number[]
          weekly_plan_ready_time: string
        }
        ComputedFields: never
        Insert: {
          app_version?: string | null
          auth: string
          created_at?: string
          device_id?: string | null
          dinner_reveal_time?: string
          enabled_dinner_reveal?: boolean
          enabled_evening_checkin?: boolean
          enabled_weekly_plan_ready?: boolean
          endpoint: string
          evening_checkin_time?: string
          id?: string
          last_used_at?: string | null
          p256dh: string
          platform?: string
          timezone?: string
          updated_at?: string
          user_agent?: string | null
          user_id: string
          weekly_plan_ready_days?: number[]
          weekly_plan_ready_time?: string
        }
        Update: {
          app_version?: string | null
          auth?: string
          created_at?: string
          device_id?: string | null
          dinner_reveal_time?: string
          enabled_dinner_reveal?: boolean
          enabled_evening_checkin?: boolean
          enabled_weekly_plan_ready?: boolean
          endpoint?: string
          evening_checkin_time?: string
          id?: string
          last_used_at?: string | null
          p256dh?: string
          platform?: string
          timezone?: string
          updated_at?: string
          user_agent?: string | null
          user_id?: string
          weekly_plan_ready_days?: number[]
          weekly_plan_ready_time?: string
        }
        Relationships: []
      }
      saved_meals: {
        Row: {
          created_at: string
          frequency: string
          household_id: string
          id: string
          include_in_plan: boolean
          meal_description: string | null
          meal_name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          frequency?: string
          household_id: string
          id?: string
          include_in_plan?: boolean
          meal_description?: string | null
          meal_name: string
        }
        Update: {
          created_at?: string
          frequency?: string
          household_id?: string
          id?: string
          include_in_plan?: boolean
          meal_description?: string | null
          meal_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "saved_meals_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      saved_takeout_preferences: {
        Row: {
          avg_cost: number | null
          created_at: string
          cuisine_type: string
          household_id: string
          id: string
          notes: string | null
          restaurant_name: string | null
        }
        ComputedFields: never
        Insert: {
          avg_cost?: number | null
          created_at?: string
          cuisine_type: string
          household_id: string
          id?: string
          notes?: string | null
          restaurant_name?: string | null
        }
        Update: {
          avg_cost?: number | null
          created_at?: string
          cuisine_type?: string
          household_id?: string
          id?: string
          notes?: string | null
          restaurant_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "saved_takeout_preferences_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      scheduled_push_claims: {
        Row: {
          created_at: string
          event_id: string
          household_id: string
          local_date: string
          slot: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_id?: string
          household_id: string
          local_date: string
          slot: string
        }
        Update: {
          created_at?: string
          event_id?: string
          household_id?: string
          local_date?: string
          slot?: string
        }
        Relationships: [
          {
            foreignKeyName: "scheduled_push_claims_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      study_signups: {
        Row: {
          consent: boolean
          created_at: string
          current_planning_tool: string | null
          email: string
          heard_about: string | null
          household_type: string | null
          id: string
          landing_path: string | null
          name: string | null
          referrer: string | null
          status: string
          user_id: string | null
          utm_campaign: string | null
          utm_content: string | null
          utm_medium: string | null
          utm_source: string | null
        }
        ComputedFields: never
        Insert: {
          consent?: boolean
          created_at?: string
          current_planning_tool?: string | null
          email: string
          heard_about?: string | null
          household_type?: string | null
          id?: string
          landing_path?: string | null
          name?: string | null
          referrer?: string | null
          status?: string
          user_id?: string | null
          utm_campaign?: string | null
          utm_content?: string | null
          utm_medium?: string | null
          utm_source?: string | null
        }
        Update: {
          consent?: boolean
          created_at?: string
          current_planning_tool?: string | null
          email?: string
          heard_about?: string | null
          household_type?: string | null
          id?: string
          landing_path?: string | null
          name?: string | null
          referrer?: string | null
          status?: string
          user_id?: string | null
          utm_campaign?: string | null
          utm_content?: string | null
          utm_medium?: string | null
          utm_source?: string | null
        }
        Relationships: []
      }
      subscriptions: {
        Row: {
          cancel_at: string | null
          cancel_at_period_end: boolean
          created_at: string
          current_period_end: string | null
          current_period_start: string | null
          environment: string
          id: string
          past_due_since: string | null
          price_id: string
          product_id: string
          status: string
          stripe_customer_id: string
          stripe_subscription_id: string
          trial_end: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cancel_at?: string | null
          cancel_at_period_end?: boolean
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string | null
          environment?: string
          id?: string
          past_due_since?: string | null
          price_id: string
          product_id: string
          status?: string
          stripe_customer_id: string
          stripe_subscription_id: string
          trial_end?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          cancel_at?: string | null
          cancel_at_period_end?: boolean
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string | null
          environment?: string
          id?: string
          past_due_since?: string | null
          price_id?: string
          product_id?: string
          status?: string
          stripe_customer_id?: string
          stripe_subscription_id?: string
          trial_end?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      suppressed_emails: {
        Row: {
          created_at: string
          email: string
          id: string
          metadata: Json | null
          reason: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          metadata?: Json | null
          reason: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          metadata?: Json | null
          reason?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      weekly_contexts: {
        Row: {
          budget_week: boolean | null
          chaotic_week: boolean | null
          created_at: string
          guests_visiting: boolean | null
          high_protein_week: boolean | null
          household_id: string
          id: string
          low_cleanup_week: boolean | null
          newborn_in_house: boolean | null
          one_parent_traveling: boolean | null
          sick_week: boolean | null
          sports_week: boolean | null
          updated_at: string
          week_start: string
        }
        ComputedFields: never
        Insert: {
          budget_week?: boolean | null
          chaotic_week?: boolean | null
          created_at?: string
          guests_visiting?: boolean | null
          high_protein_week?: boolean | null
          household_id: string
          id?: string
          low_cleanup_week?: boolean | null
          newborn_in_house?: boolean | null
          one_parent_traveling?: boolean | null
          sick_week?: boolean | null
          sports_week?: boolean | null
          updated_at?: string
          week_start: string
        }
        Update: {
          budget_week?: boolean | null
          chaotic_week?: boolean | null
          created_at?: string
          guests_visiting?: boolean | null
          high_protein_week?: boolean | null
          household_id?: string
          id?: string
          low_cleanup_week?: boolean | null
          newborn_in_house?: boolean | null
          one_parent_traveling?: boolean | null
          sick_week?: boolean | null
          sports_week?: boolean | null
          updated_at?: string
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "weekly_contexts_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
      weekly_plans: {
        Row: {
          context_id: string | null
          created_at: string
          household_id: string
          id: string
          reality_message: string | null
          reality_score: number | null
          updated_at: string
          week_start: string
        }
        ComputedFields: never
        Insert: {
          context_id?: string | null
          created_at?: string
          household_id: string
          id?: string
          reality_message?: string | null
          reality_score?: number | null
          updated_at?: string
          week_start: string
        }
        Update: {
          context_id?: string | null
          created_at?: string
          household_id?: string
          id?: string
          reality_message?: string | null
          reality_score?: number | null
          updated_at?: string
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "weekly_plans_context_id_fkey"
            columns: ["context_id"]
            isOneToOne: false
            referencedRelation: "weekly_contexts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "weekly_plans_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      logged_dinners: {
        Row: {
          created_at: string | null
          effort_level: string | null
          household_id: string | null
          id: string | null
          outcome: string | null
          plan_date: string | null
          plan_day_id: string | null
          tags: string[] | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      claim_gift_redemption: {
        Args: { p_code: string; p_environment: string; p_user_id: string }
        Returns: Json
      }
      claim_scheduled_push: {
        Args: {
          p_local_date: string
          p_slot: string
          p_timezone: string
          p_user_id: string
        }
        Returns: string
      }
      ffos_acquire_ai: { Args: { p_operation: string }; Returns: Json }
      ffos_release_ai: { Args: { p_token: string }; Returns: undefined }
      get_admin_retention_data: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_admin_signup_sources: {
        Args: Record<PropertyKey, never>
        Returns: {
          campaign: string
          latest_signup: string
          medium: string
          signups: number
          source: string
        }[]
      }
      get_admin_study_signups: {
        Args: Record<PropertyKey, never>
        Returns: {
          account_created: boolean
          consent: boolean
          created_at: string
          current_planning_tool: string
          email: string
          has_first_plan: boolean
          household_type: string
          id: string
          name: string
          status: string
          user_id: string
        }[]
      }
      get_my_gift_access: {
        Args: { check_env: string }
        Returns: {
          access_ends_at: string
          from_name: string
        }[]
      }
      get_study_signup_status: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      has_billing_access: {
        Args: { check_env: string; user_uuid: string }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      link_existing_study_signup: { Args: { p_email: string }; Returns: string }
    }
    Enums: {
      app_role: "admin" | "moderator" | "user"
      feedback_type:
        | "loved"
        | "okay"
        | "kids_refused"
        | "too_hard"
        | "good_leftovers"
        | "reorder_worthy"
      meal_mode: "cook" | "leftovers" | "takeout" | "dine_out" | "emergency"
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
      app_role: ["admin", "moderator", "user"],
      feedback_type: [
        "loved",
        "okay",
        "kids_refused",
        "too_hard",
        "good_leftovers",
        "reorder_worthy",
      ],
      meal_mode: ["cook", "leftovers", "takeout", "dine_out", "emergency"],
    },
  },
} as const
