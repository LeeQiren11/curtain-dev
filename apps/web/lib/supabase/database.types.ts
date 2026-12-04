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
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      app_settings: {
        Row: {
          description: string | null
          key: string
          updated_at: string
          updated_by: string | null
          value: Json
        }
        Insert: {
          description?: string | null
          key: string
          updated_at?: string
          updated_by?: string | null
          value: Json
        }
        Update: {
          description?: string | null
          key?: string
          updated_at?: string
          updated_by?: string | null
          value?: Json
        }
        Relationships: [
          {
            foreignKeyName: "app_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          actor: string | null
          actor_role: Database["public"]["Enums"]["user_role"] | null
          after: Json | null
          at: string
          before: Json | null
          id: number
          ip: unknown
          record_id: string | null
          table_name: string
        }
        Insert: {
          action: string
          actor?: string | null
          actor_role?: Database["public"]["Enums"]["user_role"] | null
          after?: Json | null
          at?: string
          before?: Json | null
          id?: number
          ip?: unknown
          record_id?: string | null
          table_name: string
        }
        Update: {
          action?: string
          actor?: string | null
          actor_role?: Database["public"]["Enums"]["user_role"] | null
          after?: Json | null
          at?: string
          before?: Json | null
          id?: number
          ip?: unknown
          record_id?: string | null
          table_name?: string
        }
        Relationships: []
      }
      canned_responses: {
        Row: {
          body: string
          code: string
          id: string
          lang: string
        }
        Insert: {
          body: string
          code: string
          id?: string
          lang: string
        }
        Update: {
          body?: string
          code?: string
          id?: string
          lang?: string
        }
        Relationships: [
          {
            foreignKeyName: "canned_responses_lang_fkey"
            columns: ["lang"]
            isOneToOne: false
            referencedRelation: "locales"
            referencedColumns: ["code"]
          },
        ]
      }
      chat_links: {
        Row: {
          chatwoot_conversation_id: number
          country_code: string | null
          created_at: string
          customer_id: string | null
          id: string
          lead_id: string | null
          locale: string | null
        }
        Insert: {
          chatwoot_conversation_id: number
          country_code?: string | null
          created_at?: string
          customer_id?: string | null
          id?: string
          lead_id?: string | null
          locale?: string | null
        }
        Update: {
          chatwoot_conversation_id?: number
          country_code?: string | null
          created_at?: string
          customer_id?: string | null
          id?: string
          lead_id?: string | null
          locale?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "chat_links_country_code_fkey"
            columns: ["country_code"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "chat_links_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_links_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_links_locale_fkey"
            columns: ["locale"]
            isOneToOne: false
            referencedRelation: "locales"
            referencedColumns: ["code"]
          },
        ]
      }
      catalog_albums: {
        Row: {
          category: string
          cover_url: string | null
          created_at: string
          created_by: string | null
          factory_id: string | null
          id: string
          pages: string[]
          pdf_url: string | null
          published_at: string | null
          review_note: string | null
          sort: number
          source: string
          status: string
          title: Json
          updated_at: string
        }
        Insert: {
          category: string
          cover_url?: string | null
          created_at?: string
          created_by?: string | null
          factory_id?: string | null
          id?: string
          pages?: string[]
          pdf_url?: string | null
          published_at?: string | null
          review_note?: string | null
          sort?: number
          source: string
          status?: string
          title?: Json
          updated_at?: string
        }
        Update: {
          category?: string
          cover_url?: string | null
          created_at?: string
          created_by?: string | null
          factory_id?: string | null
          id?: string
          pages?: string[]
          pdf_url?: string | null
          published_at?: string | null
          review_note?: string | null
          sort?: number
          source?: string
          status?: string
          title?: Json
          updated_at?: string
        }
        Relationships: []
      }
      chat_conversations: {
        Row: {
          agent_read_at: string | null
          assigned_to: string | null
          bot_active: boolean
          country_code: string | null
          created_at: string
          customer_id: string | null
          id: string
          last_message_at: string
          last_visitor_message_at: string | null
          locale: string | null
          page_url: string | null
          status: string
          visitor_contact: string | null
          visitor_name: string | null
          visitor_read_at: string | null
          visitor_ip_hash: string | null
          visitor_token_hash: string
        }
        Insert: {
          agent_read_at?: string | null
          assigned_to?: string | null
          bot_active?: boolean
          country_code?: string | null
          created_at?: string
          customer_id?: string | null
          id?: string
          last_message_at?: string
          last_visitor_message_at?: string | null
          locale?: string | null
          page_url?: string | null
          status?: string
          visitor_contact?: string | null
          visitor_name?: string | null
          visitor_read_at?: string | null
          visitor_ip_hash?: string | null
          visitor_token_hash: string
        }
        Update: {
          agent_read_at?: string | null
          assigned_to?: string | null
          bot_active?: boolean
          country_code?: string | null
          created_at?: string
          customer_id?: string | null
          id?: string
          last_message_at?: string
          last_visitor_message_at?: string | null
          locale?: string | null
          page_url?: string | null
          status?: string
          visitor_contact?: string | null
          visitor_name?: string | null
          visitor_read_at?: string | null
          visitor_ip_hash?: string | null
          visitor_token_hash?: string
        }
        Relationships: []
      }
      chat_messages: {
        Row: {
          agent_id: string | null
          body: string | null
          conversation_id: string
          created_at: string
          id: number
          image_path: string | null
          sender: string
        }
        Insert: {
          agent_id?: string | null
          body?: string | null
          conversation_id: string
          created_at?: string
          id?: number
          image_path?: string | null
          sender: string
        }
        Update: {
          agent_id?: string | null
          body?: string | null
          conversation_id?: string
          created_at?: string
          id?: number
          image_path?: string | null
          sender?: string
        }
        Relationships: []
      }
      cms_items: {
        Row: {
          body: Json
          created_at: string
          id: string
          image_url: string | null
          is_active: boolean
          kind: string
          link_url: string | null
          meta: Json
          sort: number
          subtitle: Json
          title: Json
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          body?: Json
          created_at?: string
          id?: string
          image_url?: string | null
          is_active?: boolean
          kind: string
          link_url?: string | null
          meta?: Json
          sort?: number
          subtitle?: Json
          title?: Json
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          body?: Json
          created_at?: string
          id?: string
          image_url?: string | null
          is_active?: boolean
          kind?: string
          link_url?: string | null
          meta?: Json
          sort?: number
          subtitle?: Json
          title?: Json
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      contact_channels: {
        Row: {
          channel: string
          country_code: string
          enabled: boolean
          id: string
          sort: number
          value: string
        }
        Insert: {
          channel: string
          country_code: string
          enabled?: boolean
          id?: string
          sort?: number
          value: string
        }
        Update: {
          channel?: string
          country_code?: string
          enabled?: boolean
          id?: string
          sort?: number
          value?: string
        }
        Relationships: [
          {
            foreignKeyName: "contact_channels_country_code_fkey"
            columns: ["country_code"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["code"]
          },
        ]
      }
      countries: {
        Row: {
          tax_note: string | null
          code: string
          currency: string
          default_locale: string
          enabled: boolean
          locales_allowed: string[]
          name: Json
          sort: number
          tax_label: string | null
          tax_rate: number | null
          timezone: string
        }
        Insert: {
          tax_note?: string | null
          code: string
          currency: string
          default_locale: string
          enabled?: boolean
          locales_allowed: string[]
          name: Json
          sort?: number
          tax_label?: string | null
          tax_rate?: number | null
          timezone: string
        }
        Update: {
          tax_note?: string | null
          code?: string
          currency?: string
          default_locale?: string
          enabled?: boolean
          locales_allowed?: string[]
          name?: Json
          sort?: number
          tax_label?: string | null
          tax_rate?: number | null
          timezone?: string
        }
        Relationships: []
      }
      customs_docs: {
        Row: {
          batch_id: string | null
          created_at: string
          doc_no: string | null
          doc_type: string
          file_url: string | null
          id: string
          order_id: string | null
          uploaded_by: string | null
        }
        Insert: {
          batch_id?: string | null
          created_at?: string
          doc_no?: string | null
          doc_type: string
          file_url?: string | null
          id?: string
          order_id?: string | null
          uploaded_by?: string | null
        }
        Update: {
          batch_id?: string | null
          created_at?: string
          doc_no?: string | null
          doc_type?: string
          file_url?: string | null
          id?: string
          order_id?: string | null
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "customs_docs_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "shipment_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customs_docs_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customs_docs_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      customs_events: {
        Row: {
          batch_id: string
          created_at: string
          created_by: string | null
          id: number
          node: string
          note: string | null
          occurred_at: string
        }
        Insert: {
          batch_id: string
          created_at?: string
          created_by?: string | null
          id?: number
          node: string
          note?: string | null
          occurred_at: string
        }
        Update: {
          batch_id?: string
          created_at?: string
          created_by?: string | null
          id?: number
          node?: string
          note?: string | null
          occurred_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "customs_events_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "shipment_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customs_events_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      discount_policies: {
        Row: {
          id: string
          max_discount_rate: number
          requires_approval_above: number | null
          role: Database["public"]["Enums"]["user_role"]
        }
        Insert: {
          id?: string
          max_discount_rate?: number
          requires_approval_above?: number | null
          role: Database["public"]["Enums"]["user_role"]
        }
        Update: {
          id?: string
          max_discount_rate?: number
          requires_approval_above?: number | null
          role?: Database["public"]["Enums"]["user_role"]
        }
        Relationships: []
      }
      factories: {
        Row: {
          capacity: Json | null
          certifications: Json | null
          code: string
          cover_url: string | null
          created_at: string
          id: string
          intro: Json | null
          is_public: boolean
          name: Json
          profile_draft: Json | null
          profile_status: string
        }
        Insert: {
          capacity?: Json | null
          certifications?: Json | null
          code: string
          cover_url?: string | null
          created_at?: string
          id?: string
          intro?: Json | null
          is_public?: boolean
          name: Json
          profile_draft?: Json | null
          profile_status?: string
        }
        Update: {
          capacity?: Json | null
          certifications?: Json | null
          code?: string
          cover_url?: string | null
          created_at?: string
          id?: string
          intro?: Json | null
          is_public?: boolean
          name?: Json
          profile_draft?: Json | null
          profile_status?: string
        }
        Relationships: []
      }
      factory_private: {
        Row: {
          address: string | null
          annual_fee: number | null
          annual_fee_expires_on: string | null
          bank_info: string | null
          contact_name: string | null
          factory_id: string
          phone: string | null
          wechat: string | null
        }
        Insert: {
          address?: string | null
          annual_fee?: number | null
          annual_fee_expires_on?: string | null
          bank_info?: string | null
          contact_name?: string | null
          factory_id: string
          phone?: string | null
          wechat?: string | null
        }
        Update: {
          address?: string | null
          annual_fee?: number | null
          annual_fee_expires_on?: string | null
          bank_info?: string | null
          contact_name?: string | null
          factory_id?: string
          phone?: string | null
          wechat?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "factory_private_factory_id_fkey"
            columns: ["factory_id"]
            isOneToOne: true
            referencedRelation: "factories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "factory_private_factory_id_fkey"
            columns: ["factory_id"]
            isOneToOne: true
            referencedRelation: "v_public_factories"
            referencedColumns: ["id"]
          },
        ]
      }
      follow_ups: {
        Row: {
          assignee: string | null
          done: boolean
          due_at: string
          id: string
          lead_id: string | null
          quote_id: string | null
        }
        Insert: {
          assignee?: string | null
          done?: boolean
          due_at: string
          id?: string
          lead_id?: string | null
          quote_id?: string | null
        }
        Update: {
          assignee?: string | null
          done?: boolean
          due_at?: string
          id?: string
          lead_id?: string | null
          quote_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "follow_ups_assignee_fkey"
            columns: ["assignee"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "follow_ups_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "follow_ups_quote_id_fkey"
            columns: ["quote_id"]
            isOneToOne: false
            referencedRelation: "quotes"
            referencedColumns: ["id"]
          },
        ]
      }
      fx_rates: {
        Row: {
          effective_at: string
          id: number
          quote: string
          rate: number
          source: string
        }
        Insert: {
          effective_at?: string
          id?: number
          quote: string
          rate: number
          source?: string
        }
        Update: {
          effective_at?: string
          id?: number
          quote?: string
          rate?: number
          source?: string
        }
        Relationships: []
      }
      gps_tags: {
        Row: {
          activated_at: string | null
          bound_parcel_id: string | null
          id: string
          last_seen_at: string | null
          provider: string
          status: string
          tag_code: string
        }
        Insert: {
          activated_at?: string | null
          bound_parcel_id?: string | null
          id?: string
          last_seen_at?: string | null
          provider: string
          status?: string
          tag_code: string
        }
        Update: {
          activated_at?: string | null
          bound_parcel_id?: string | null
          id?: string
          last_seen_at?: string | null
          provider?: string
          status?: string
          tag_code?: string
        }
        Relationships: [
          {
            foreignKeyName: "gps_tags_bound_parcel_id_fkey"
            columns: ["bound_parcel_id"]
            isOneToOne: false
            referencedRelation: "parcels"
            referencedColumns: ["id"]
          },
        ]
      }
      leads: {
        Row: {
          assigned_to: string | null
          country_code: string | null
          created_at: string
          customer_id: string | null
          id: string
          interest_category: string | null
          locale: string | null
          source_channel: string | null
          status: string
        }
        Insert: {
          assigned_to?: string | null
          country_code?: string | null
          created_at?: string
          customer_id?: string | null
          id?: string
          interest_category?: string | null
          locale?: string | null
          source_channel?: string | null
          status?: string
        }
        Update: {
          assigned_to?: string | null
          country_code?: string | null
          created_at?: string
          customer_id?: string | null
          id?: string
          interest_category?: string | null
          locale?: string | null
          source_channel?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "leads_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_country_code_fkey"
            columns: ["country_code"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "leads_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leads_locale_fkey"
            columns: ["locale"]
            isOneToOne: false
            referencedRelation: "locales"
            referencedColumns: ["code"]
          },
        ]
      }
      locales: {
        Row: {
          code: string
          enabled: boolean
          fallback: string | null
          name: string
        }
        Insert: {
          code: string
          enabled?: boolean
          fallback?: string | null
          name: string
        }
        Update: {
          code?: string
          enabled?: boolean
          fallback?: string | null
          name?: string
        }
        Relationships: []
      }
      message_translations: {
        Row: {
          cache_key: string | null
          chatwoot_message_id: number | null
          created_at: string
          id: number
          original: string
          provider: string
          source_lang: string
          target_lang: string
          translated: string
        }
        Insert: {
          cache_key?: string | null
          chatwoot_message_id?: number | null
          created_at?: string
          id?: number
          original: string
          provider: string
          source_lang: string
          target_lang: string
          translated: string
        }
        Update: {
          cache_key?: string | null
          chatwoot_message_id?: number | null
          created_at?: string
          id?: number
          original?: string
          provider?: string
          source_lang?: string
          target_lang?: string
          translated?: string
        }
        Relationships: []
      }
      order_items: {
        Row: {
          id: string
          line_total_usd: number
          order_id: string
          qty: number
          sku_id: string
          unit_price_usd: number
        }
        Insert: {
          id?: string
          line_total_usd: number
          order_id: string
          qty: number
          sku_id: string
          unit_price_usd: number
        }
        Update: {
          id?: string
          line_total_usd?: number
          order_id?: string
          qty?: number
          sku_id?: string
          unit_price_usd?: number
        }
        Relationships: [
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_sku_id_fkey"
            columns: ["sku_id"]
            isOneToOne: false
            referencedRelation: "skus"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_sku_id_fkey"
            columns: ["sku_id"]
            isOneToOne: false
            referencedRelation: "v_public_skus"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          tax_label: string | null
          tax_rate: number
          tax_usd: number
          cancel_reason: string | null
          consignee: Json
          country_code: string
          created_at: string
          created_by: string | null
          cs_note: string | null
          cs_review: string
          cs_reviewed_at: string | null
          cs_reviewed_by: string | null
          customer_id: string
          completed_at: string | null
          delivered_at: string | null
          display_currency: string
          exhibition_id: string | null
          fx_usd_to_local: number
          id: string
          note: string | null
          payment_instructions: Json | null
          order_no: string
          payment_state: Database["public"]["Enums"]["payment_state"]
          plan: Database["public"]["Enums"]["payment_plan"]
          quote_id: string | null
          recipient_code: string
          source: Database["public"]["Enums"]["order_source"]
          status: Database["public"]["Enums"]["order_status"]
          total_usd: number
        }
        Insert: {
          tax_label?: string | null
          tax_rate?: number
          tax_usd?: number
          cancel_reason?: string | null
          consignee: Json
          country_code: string
          created_at?: string
          created_by?: string | null
          cs_note?: string | null
          cs_review?: string
          cs_reviewed_at?: string | null
          cs_reviewed_by?: string | null
          customer_id: string
          display_currency: string
          exhibition_id?: string | null
          fx_usd_to_local: number
          id?: string
          note?: string | null
          payment_instructions?: Json | null
          order_no: string
          payment_state?: Database["public"]["Enums"]["payment_state"]
          plan: Database["public"]["Enums"]["payment_plan"]
          quote_id?: string | null
          recipient_code?: string
          source?: Database["public"]["Enums"]["order_source"]
          status?: Database["public"]["Enums"]["order_status"]
          total_usd: number
        }
        Update: {
          tax_label?: string | null
          tax_rate?: number
          tax_usd?: number
          cancel_reason?: string | null
          consignee?: Json
          country_code?: string
          created_at?: string
          created_by?: string | null
          cs_note?: string | null
          cs_review?: string
          cs_reviewed_at?: string | null
          cs_reviewed_by?: string | null
          customer_id?: string
          completed_at?: string | null
          delivered_at?: string | null
          display_currency?: string
          exhibition_id?: string | null
          fx_usd_to_local?: number
          id?: string
          note?: string | null
          payment_instructions?: Json | null
          order_no?: string
          payment_state?: Database["public"]["Enums"]["payment_state"]
          plan?: Database["public"]["Enums"]["payment_plan"]
          quote_id?: string | null
          recipient_code?: string
          source?: Database["public"]["Enums"]["order_source"]
          status?: Database["public"]["Enums"]["order_status"]
          total_usd?: number
        }
        Relationships: [
          {
            foreignKeyName: "orders_country_code_fkey"
            columns: ["country_code"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "orders_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_quote_fk"
            columns: ["quote_id"]
            isOneToOne: false
            referencedRelation: "quotes"
            referencedColumns: ["id"]
          },
        ]
      }
      parcels: {
        Row: {
          batch_id: string
          cartons: number | null
          gps_tag_id: string | null
          id: string
          label_no: string
          order_id: string
          status: string
          volume_cbm: number | null
          weight_kg: number | null
        }
        Insert: {
          batch_id: string
          cartons?: number | null
          gps_tag_id?: string | null
          id?: string
          label_no: string
          order_id: string
          status?: string
          volume_cbm?: number | null
          weight_kg?: number | null
        }
        Update: {
          batch_id?: string
          cartons?: number | null
          gps_tag_id?: string | null
          id?: string
          label_no?: string
          order_id?: string
          status?: string
          volume_cbm?: number | null
          weight_kg?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "parcels_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "shipment_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "parcels_gps_fk"
            columns: ["gps_tag_id"]
            isOneToOne: false
            referencedRelation: "gps_tags"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "parcels_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_accounts: {
        Row: {
          account_name: string | null
          account_no: string | null
          country_code: string
          currency: string
          details: Json
          id: string
          is_active: boolean
          label: Json
          qr_image_url: string | null
          type: string
        }
        Insert: {
          account_name?: string | null
          account_no?: string | null
          country_code: string
          currency: string
          details?: Json
          id?: string
          is_active?: boolean
          label: Json
          qr_image_url?: string | null
          type: string
        }
        Update: {
          account_name?: string | null
          account_no?: string | null
          country_code?: string
          currency?: string
          details?: Json
          id?: string
          is_active?: boolean
          label?: Json
          qr_image_url?: string | null
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_accounts_country_code_fkey"
            columns: ["country_code"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["code"]
          },
        ]
      }
      payment_gateway_secrets: {
        Row: {
          provider: string
          secrets: Json
          updated_at: string
        }
        Insert: {
          provider: string
          secrets?: Json
          updated_at?: string
        }
        Update: {
          provider?: string
          secrets?: Json
          updated_at?: string
        }
        Relationships: []
      }
      payment_gateway_sessions: {
        Row: {
          amount: number
          checkout_url: string | null
          completed_at: string | null
          created_at: string
          created_by: string | null
          currency: string
          external_id: string | null
          id: string
          method: string
          payment_id: string
          provider: string
          provider_ref: string | null
          result: Json | null
          status: string
        }
        Insert: {
          amount: number
          checkout_url?: string | null
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          currency: string
          external_id?: string | null
          id?: string
          method: string
          payment_id: string
          provider: string
          provider_ref?: string | null
          result?: Json | null
          status?: string
        }
        Update: {
          amount?: number
          checkout_url?: string | null
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          currency?: string
          external_id?: string | null
          id?: string
          method?: string
          payment_id?: string
          provider?: string
          provider_ref?: string | null
          result?: Json | null
          status?: string
        }
        Relationships: []
      }
      payment_gateways: {
        Row: {
          charge_currency: string
          countries: string[]
          enabled: boolean
          methods: string[]
          mode: string
          provider: string
          public_config: Json
          sort: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          charge_currency?: string
          countries?: string[]
          enabled?: boolean
          methods?: string[]
          mode?: string
          provider: string
          public_config?: Json
          sort?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          charge_currency?: string
          countries?: string[]
          enabled?: boolean
          methods?: string[]
          mode?: string
          provider?: string
          public_config?: Json
          sort?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      payment_method_fees: {
        Row: {
          fee_fixed_usd: number
          fee_percent: number
          method: string
          note: string | null
          sort: number
          updated_at: string
        }
        Insert: {
          fee_fixed_usd?: number
          fee_percent?: number
          method: string
          note?: string | null
          sort?: number
          updated_at?: string
        }
        Update: {
          fee_fixed_usd?: number
          fee_percent?: number
          method?: string
          note?: string | null
          sort?: number
          updated_at?: string
        }
        Relationships: []
      }
      payments: {
        Row: {
          method: string | null
          method_fee_usd: number
          tax_usd: number
          account_id: string | null
          account_snapshot: Json | null
          actual_amount: number
          amount_local: number
          amount_usd: number
          bank_txn_ref: string | null
          created_at: string
          currency: string
          fee_amount: number | null
          fx_note: string | null
          id: string
          kind: Database["public"]["Enums"]["payment_kind"]
          order_id: string
          paid_amount: number | null
          paid_at: string | null
          proof_hash: string | null
          proof_url: string | null
          reference_code: string
          reject_reason: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          second_reviewed_by: string | null
          status: Database["public"]["Enums"]["review_status"]
          submit_note: string | null
          submitted_at: string | null
          submitted_by: string | null
        }
        Insert: {
          method?: string | null
          method_fee_usd?: number
          tax_usd?: number
          account_id?: string | null
          account_snapshot?: Json | null
          actual_amount?: number
          amount_local: number
          amount_usd: number
          bank_txn_ref?: string | null
          created_at?: string
          currency: string
          fee_amount?: number | null
          fx_note?: string | null
          id?: string
          kind: Database["public"]["Enums"]["payment_kind"]
          order_id: string
          paid_amount?: number | null
          paid_at?: string | null
          proof_hash?: string | null
          proof_url?: string | null
          reference_code: string
          reject_reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          second_reviewed_by?: string | null
          status?: Database["public"]["Enums"]["review_status"]
          submit_note?: string | null
          submitted_at?: string | null
          submitted_by?: string | null
        }
        Update: {
          method?: string | null
          method_fee_usd?: number
          tax_usd?: number
          account_id?: string | null
          account_snapshot?: Json | null
          actual_amount?: number
          amount_local?: number
          amount_usd?: number
          bank_txn_ref?: string | null
          created_at?: string
          currency?: string
          fee_amount?: number | null
          fx_note?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["payment_kind"]
          order_id?: string
          paid_amount?: number | null
          paid_at?: string | null
          proof_hash?: string | null
          proof_url?: string | null
          reference_code?: string
          reject_reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          second_reviewed_by?: string | null
          status?: Database["public"]["Enums"]["review_status"]
          submit_note?: string | null
          submitted_at?: string | null
          submitted_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payments_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "payment_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_second_reviewed_by_fkey"
            columns: ["second_reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_submitted_by_fkey"
            columns: ["submitted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      pricing_rules: {
        Row: {
          category: string | null
          created_at: string
          factory_id: string | null
          id: string
          markup_rate: number
        }
        Insert: {
          category?: string | null
          created_at?: string
          factory_id?: string | null
          id?: string
          markup_rate?: number
        }
        Update: {
          category?: string | null
          created_at?: string
          factory_id?: string | null
          id?: string
          markup_rate?: number
        }
        Relationships: [
          {
            foreignKeyName: "pricing_rules_factory_id_fkey"
            columns: ["factory_id"]
            isOneToOne: false
            referencedRelation: "factories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pricing_rules_factory_id_fkey"
            columns: ["factory_id"]
            isOneToOne: false
            referencedRelation: "v_public_factories"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          category: string
          cover_url: string | null
          created_at: string
          description: Json | null
          factory_id: string
          id: string
          name: Json
          status: string
          translation_status: Json
        }
        Insert: {
          category: string
          cover_url?: string | null
          created_at?: string
          description?: Json | null
          factory_id: string
          id?: string
          name: Json
          status?: string
          translation_status?: Json
        }
        Update: {
          category?: string
          cover_url?: string | null
          created_at?: string
          description?: Json | null
          factory_id?: string
          id?: string
          name?: Json
          status?: string
          translation_status?: Json
        }
        Relationships: [
          {
            foreignKeyName: "products_factory_id_fkey"
            columns: ["factory_id"]
            isOneToOne: false
            referencedRelation: "factories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_factory_id_fkey"
            columns: ["factory_id"]
            isOneToOne: false
            referencedRelation: "v_public_factories"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          agent_countries: string[] | null
          agent_languages: string[] | null
          company: string | null
          country_code: string | null
          created_at: string
          factory_id: string | null
          full_name: string | null
          id: string
          is_active: boolean
          locale: string | null
          phone: string | null
          role: Database["public"]["Enums"]["user_role"]
        }
        Insert: {
          agent_countries?: string[] | null
          agent_languages?: string[] | null
          company?: string | null
          country_code?: string | null
          created_at?: string
          factory_id?: string | null
          full_name?: string | null
          id: string
          is_active?: boolean
          locale?: string | null
          phone?: string | null
          role?: Database["public"]["Enums"]["user_role"]
        }
        Update: {
          agent_countries?: string[] | null
          agent_languages?: string[] | null
          company?: string | null
          country_code?: string | null
          created_at?: string
          factory_id?: string | null
          full_name?: string | null
          id?: string
          is_active?: boolean
          locale?: string | null
          phone?: string | null
          role?: Database["public"]["Enums"]["user_role"]
        }
        Relationships: [
          {
            foreignKeyName: "profiles_country_code_fkey"
            columns: ["country_code"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "profiles_locale_fkey"
            columns: ["locale"]
            isOneToOne: false
            referencedRelation: "locales"
            referencedColumns: ["code"]
          },
        ]
      }
      quote_items: {
        Row: {
          id: string
          line_total_usd: number
          qty: number
          quote_id: string
          sku_id: string
          unit_price_usd: number
        }
        Insert: {
          id?: string
          line_total_usd: number
          qty: number
          quote_id: string
          sku_id: string
          unit_price_usd: number
        }
        Update: {
          id?: string
          line_total_usd?: number
          qty?: number
          quote_id?: string
          sku_id?: string
          unit_price_usd?: number
        }
        Relationships: [
          {
            foreignKeyName: "quote_items_quote_id_fkey"
            columns: ["quote_id"]
            isOneToOne: false
            referencedRelation: "quotes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quote_items_sku_id_fkey"
            columns: ["sku_id"]
            isOneToOne: false
            referencedRelation: "skus"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quote_items_sku_id_fkey"
            columns: ["sku_id"]
            isOneToOne: false
            referencedRelation: "v_public_skus"
            referencedColumns: ["id"]
          },
        ]
      }
      quotes: {
        Row: {
          country_code: string | null
          currency: string | null
          fx_usd_to_local: number | null
          note: string | null
          created_at: string
          created_by: string
          customer_id: string | null
          id: string
          lead_id: string | null
          quote_no: string
          share_token: string
          status: string
          total_usd: number
          valid_until: string | null
        }
        Insert: {
          country_code?: string | null
          currency?: string | null
          fx_usd_to_local?: number | null
          note?: string | null
          created_at?: string
          created_by: string
          customer_id?: string | null
          id?: string
          lead_id?: string | null
          quote_no: string
          share_token?: string
          status?: string
          total_usd?: number
          valid_until?: string | null
        }
        Update: {
          country_code?: string | null
          currency?: string | null
          fx_usd_to_local?: number | null
          note?: string | null
          created_at?: string
          created_by?: string
          customer_id?: string | null
          id?: string
          lead_id?: string | null
          quote_no?: string
          share_token?: string
          status?: string
          total_usd?: number
          valid_until?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "quotes_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotes_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quotes_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      settlements: {
        Row: {
          created_at: string
          paid_amount_cny: number | null
          paid_by: string | null
          paid_note: string | null
          paid_ref: string | null
          amount_cny: number
          factory_id: string
          id: string
          paid_at: string | null
          status: string
          sub_order_id: string
        }
        Insert: {
          created_at?: string
          paid_amount_cny?: number | null
          paid_by?: string | null
          paid_note?: string | null
          paid_ref?: string | null
          amount_cny: number
          factory_id: string
          id?: string
          paid_at?: string | null
          status?: string
          sub_order_id: string
        }
        Update: {
          created_at?: string
          paid_amount_cny?: number | null
          paid_by?: string | null
          paid_note?: string | null
          paid_ref?: string | null
          amount_cny?: number
          factory_id?: string
          id?: string
          paid_at?: string | null
          status?: string
          sub_order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "settlements_factory_id_fkey"
            columns: ["factory_id"]
            isOneToOne: false
            referencedRelation: "factories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "settlements_factory_id_fkey"
            columns: ["factory_id"]
            isOneToOne: false
            referencedRelation: "v_public_factories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "settlements_sub_order_id_fkey"
            columns: ["sub_order_id"]
            isOneToOne: true
            referencedRelation: "sub_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "settlements_sub_order_id_fkey"
            columns: ["sub_order_id"]
            isOneToOne: true
            referencedRelation: "v_warehouse_pick"
            referencedColumns: ["sub_order_id"]
          },
        ]
      }
      shipment_batches: {
        Row: {
          batch_no: string
          bl_no: string | null
          container_no: string | null
          created_at: string
          dest_country: string
          eta: string | null
          etd: string | null
          id: string
          mode: string
          status: string
        }
        Insert: {
          batch_no: string
          bl_no?: string | null
          container_no?: string | null
          created_at?: string
          dest_country: string
          eta?: string | null
          etd?: string | null
          id?: string
          mode: string
          status?: string
        }
        Update: {
          batch_no?: string
          bl_no?: string | null
          container_no?: string | null
          created_at?: string
          dest_country?: string
          eta?: string | null
          etd?: string | null
          id?: string
          mode?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "shipment_batches_dest_country_fkey"
            columns: ["dest_country"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["code"]
          },
        ]
      }
      shipment_events: {
        Row: {
          created_at: string
          created_by: string | null
          id: number
          node: string
          note: string | null
          occurred_at: string
          order_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: number
          node: string
          note?: string | null
          occurred_at?: string
          order_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: number
          node?: string
          note?: string | null
          occurred_at?: string
          order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "shipment_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      sku_costs: {
        Row: {
          factory_price_cny: number
          sku_id: string
        }
        Insert: {
          factory_price_cny: number
          sku_id: string
        }
        Update: {
          factory_price_cny?: number
          sku_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sku_costs_sku_id_fkey"
            columns: ["sku_id"]
            isOneToOne: true
            referencedRelation: "skus"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sku_costs_sku_id_fkey"
            columns: ["sku_id"]
            isOneToOne: true
            referencedRelation: "v_public_skus"
            referencedColumns: ["id"]
          },
        ]
      }
      sku_prices: {
        Row: {
          sell_price_usd: number
          sku_id: string
          updated_at: string
        }
        Insert: {
          sell_price_usd: number
          sku_id: string
          updated_at?: string
        }
        Update: {
          sell_price_usd?: number
          sku_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sku_prices_sku_id_fkey"
            columns: ["sku_id"]
            isOneToOne: true
            referencedRelation: "skus"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sku_prices_sku_id_fkey"
            columns: ["sku_id"]
            isOneToOne: true
            referencedRelation: "v_public_skus"
            referencedColumns: ["id"]
          },
        ]
      }
      site_pages: {
        Row: {
          body: Json
          hero_url: string | null
          slug: string
          summary: Json
          title: Json
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          body?: Json
          hero_url?: string | null
          slug: string
          summary?: Json
          title?: Json
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          body?: Json
          hero_url?: string | null
          slug?: string
          summary?: Json
          title?: Json
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      social_identities: {
        Row: {
          id: string
          provider: string
          provider_uid: string
          user_id: string
          display_name: string | null
          avatar_url: string | null
          created_at: string
          last_login_at: string | null
        }
        Insert: {
          id?: string
          provider: string
          provider_uid: string
          user_id: string
          display_name?: string | null
          avatar_url?: string | null
          created_at?: string
          last_login_at?: string | null
        }
        Update: {
          id?: string
          provider?: string
          provider_uid?: string
          user_id?: string
          display_name?: string | null
          avatar_url?: string | null
          created_at?: string
          last_login_at?: string | null
        }
        Relationships: []
      }
      skus: {
        Row: {
          color: Json | null
          composition: Json | null
          id: string
          images: string[]
          is_active: boolean
          lead_time_days: number | null
          moq: number
          product_id: string
          sku_code: string
          unit: string
          weight_gsm: number | null
          width_cm: number | null
        }
        Insert: {
          color?: Json | null
          composition?: Json | null
          id?: string
          images?: string[]
          is_active?: boolean
          lead_time_days?: number | null
          moq?: number
          product_id: string
          sku_code: string
          unit?: string
          weight_gsm?: number | null
          width_cm?: number | null
        }
        Update: {
          color?: Json | null
          composition?: Json | null
          id?: string
          images?: string[]
          is_active?: boolean
          lead_time_days?: number | null
          moq?: number
          product_id?: string
          sku_code?: string
          unit?: string
          weight_gsm?: number | null
          width_cm?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "skus_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      sub_order_items: {
        Row: {
          factory_price_cny: number
          id: string
          qty: number
          sku_id: string
          sub_order_id: string
        }
        Insert: {
          factory_price_cny: number
          id?: string
          qty: number
          sku_id: string
          sub_order_id: string
        }
        Update: {
          factory_price_cny?: number
          id?: string
          qty?: number
          sku_id?: string
          sub_order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sub_order_items_sku_id_fkey"
            columns: ["sku_id"]
            isOneToOne: false
            referencedRelation: "skus"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sub_order_items_sku_id_fkey"
            columns: ["sku_id"]
            isOneToOne: false
            referencedRelation: "v_public_skus"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sub_order_items_sub_order_id_fkey"
            columns: ["sub_order_id"]
            isOneToOne: false
            referencedRelation: "sub_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sub_order_items_sub_order_id_fkey"
            columns: ["sub_order_id"]
            isOneToOne: false
            referencedRelation: "v_warehouse_pick"
            referencedColumns: ["sub_order_id"]
          },
        ]
      }
      sub_order_links: {
        Row: {
          order_id: string
          sub_order_id: string
        }
        Insert: {
          order_id: string
          sub_order_id: string
        }
        Update: {
          order_id?: string
          sub_order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sub_order_links_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sub_order_links_sub_order_id_fkey"
            columns: ["sub_order_id"]
            isOneToOne: true
            referencedRelation: "sub_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sub_order_links_sub_order_id_fkey"
            columns: ["sub_order_id"]
            isOneToOne: true
            referencedRelation: "v_warehouse_pick"
            referencedColumns: ["sub_order_id"]
          },
        ]
      }
      sub_orders: {
        Row: {
          shipping_photos: string[]
          created_at: string
          domestic_carrier: string | null
          domestic_tracking_no: string | null
          due_date: string | null
          expected_arrival_date: string | null
          factory_id: string
          id: string
          ref_no: string
          status: string
          warehouse_id: string
        }
        Insert: {
          shipping_photos?: string[]
          created_at?: string
          domestic_carrier?: string | null
          domestic_tracking_no?: string | null
          due_date?: string | null
          expected_arrival_date?: string | null
          factory_id: string
          id?: string
          ref_no: string
          status?: string
          warehouse_id: string
        }
        Update: {
          shipping_photos?: string[]
          created_at?: string
          domestic_carrier?: string | null
          domestic_tracking_no?: string | null
          due_date?: string | null
          expected_arrival_date?: string | null
          factory_id?: string
          id?: string
          ref_no?: string
          status?: string
          warehouse_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sub_orders_factory_id_fkey"
            columns: ["factory_id"]
            isOneToOne: false
            referencedRelation: "factories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sub_orders_factory_id_fkey"
            columns: ["factory_id"]
            isOneToOne: false
            referencedRelation: "v_public_factories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sub_orders_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
      tracking_points: {
        Row: {
          accuracy_m: number | null
          battery_pct: number | null
          id: number
          lat: number
          lng: number
          raw: Json | null
          recorded_at: string
          source: string
          tag_id: string
        }
        Insert: {
          accuracy_m?: number | null
          battery_pct?: number | null
          id?: number
          lat: number
          lng: number
          raw?: Json | null
          recorded_at: string
          source: string
          tag_id: string
        }
        Update: {
          accuracy_m?: number | null
          battery_pct?: number | null
          id?: number
          lat?: number
          lng?: number
          raw?: Json | null
          recorded_at?: string
          source?: string
          tag_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tracking_points_tag_id_fkey"
            columns: ["tag_id"]
            isOneToOne: false
            referencedRelation: "gps_tags"
            referencedColumns: ["id"]
          },
        ]
      }
      translation_settings: {
        Row: {
          agent_lang: string | null
          enabled: boolean
          id: string
          preview_before_send: boolean
          provider: string
          scope: string
          scope_id: string | null
        }
        Insert: {
          agent_lang?: string | null
          enabled?: boolean
          id?: string
          preview_before_send?: boolean
          provider?: string
          scope: string
          scope_id?: string | null
        }
        Update: {
          agent_lang?: string | null
          enabled?: boolean
          id?: string
          preview_before_send?: boolean
          provider?: string
          scope?: string
          scope_id?: string | null
        }
        Relationships: []
      }
      warehouse_receipts: {
        Row: {
          cartons: number | null
          id: string
          note: string | null
          photos: string[]
          qc_result: string
          received_at: string
          received_by: string
          sub_order_id: string
          volume_cbm: number | null
          weight_kg: number | null
        }
        Insert: {
          cartons?: number | null
          id?: string
          note?: string | null
          photos?: string[]
          qc_result: string
          received_at?: string
          received_by: string
          sub_order_id: string
          volume_cbm?: number | null
          weight_kg?: number | null
        }
        Update: {
          cartons?: number | null
          id?: string
          note?: string | null
          photos?: string[]
          qc_result?: string
          received_at?: string
          received_by?: string
          sub_order_id?: string
          volume_cbm?: number | null
          weight_kg?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "warehouse_receipts_received_by_fkey"
            columns: ["received_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_receipts_sub_order_id_fkey"
            columns: ["sub_order_id"]
            isOneToOne: false
            referencedRelation: "sub_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "warehouse_receipts_sub_order_id_fkey"
            columns: ["sub_order_id"]
            isOneToOne: false
            referencedRelation: "v_warehouse_pick"
            referencedColumns: ["sub_order_id"]
          },
        ]
      }
      warehouses: {
        Row: {
          address: string
          code: string
          contact: string | null
          id: string
          name: string
        }
        Insert: {
          address: string
          code: string
          contact?: string | null
          id?: string
          name: string
        }
        Update: {
          address?: string
          code?: string
          contact?: string | null
          id?: string
          name?: string
        }
        Relationships: []
      }
    }
    Views: {
      pg_all_foreign_keys: {
        Row: {
          fk_columns: unknown[] | null
          fk_constraint_name: unknown
          fk_schema_name: unknown
          fk_table_name: unknown
          fk_table_oid: unknown
          is_deferrable: boolean | null
          is_deferred: boolean | null
          match_type: string | null
          on_delete: string | null
          on_update: string | null
          pk_columns: unknown[] | null
          pk_constraint_name: unknown
          pk_index_name: unknown
          pk_schema_name: unknown
          pk_table_name: unknown
          pk_table_oid: unknown
        }
        Relationships: []
      }
      tap_funky: {
        Row: {
          args: string | null
          is_definer: boolean | null
          is_strict: boolean | null
          is_visible: boolean | null
          kind: unknown
          langoid: unknown
          name: unknown
          oid: unknown
          owner: unknown
          returns: string | null
          returns_set: boolean | null
          schema: unknown
          volatility: string | null
        }
        Relationships: []
      }
      v_public_factories: {
        Row: {
          capacity: Json | null
          certifications: Json | null
          code: string | null
          cover_url: string | null
          id: string | null
          intro: Json | null
          name: Json | null
        }
        Insert: {
          capacity?: Json | null
          certifications?: Json | null
          code?: string | null
          cover_url?: string | null
          id?: string | null
          intro?: Json | null
          name?: Json | null
        }
        Update: {
          capacity?: Json | null
          certifications?: Json | null
          code?: string | null
          cover_url?: string | null
          id?: string | null
          intro?: Json | null
          name?: Json | null
        }
        Relationships: []
      }
      v_public_skus: {
        Row: {
          category: string | null
          color: Json | null
          composition: Json | null
          factory_code: string | null
          id: string | null
          images: string[] | null
          lead_time_days: number | null
          moq: number | null
          product_id: string | null
          product_name: Json | null
          sell_price_usd: number | null
          sku_code: string | null
          unit: string | null
          weight_gsm: number | null
          width_cm: number | null
        }
        Relationships: [
          {
            foreignKeyName: "skus_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      v_fin_settlements: {
        Row: {
          amount_cny: number | null
          created_at: string | null
          factory_code: string | null
          factory_id: string | null
          factory_name: Json | null
          id: string | null
          paid_amount_cny: number | null
          paid_at: string | null
          paid_note: string | null
          paid_ref: string | null
          received_at: string | null
          ref_no: string | null
          status: string | null
          sub_order_id: string | null
          sub_order_status: string | null
        }
        Relationships: []
      }
      v_public_albums: {
        Row: {
          category: string | null
          cover_url: string | null
          factory_code: string | null
          id: string | null
          page_count: number | null
          pages: string[] | null
          pdf_url: string | null
          published_at: string | null
          sort: number | null
          source: string | null
          title: Json | null
        }
        Relationships: []
      }
      v_warehouse_parcels: {
        Row: {
          batch_id: string | null
          cartons: number | null
          id: string | null
          label_no: string | null
          order_no: string | null
          recipient_code: string | null
          status: string | null
          tag_code: string | null
          volume_cbm: number | null
          weight_kg: number | null
        }
        Relationships: []
      }
      v_warehouse_pick: {
        Row: {
          dest_country: string | null
          order_no: string | null
          qty: number | null
          recipient_code: string | null
          ref_no: string | null
          release_ready: boolean | null
          sku_code: string | null
          sub_order_id: string | null
          sub_order_status: string | null
          warehouse_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "orders_country_code_fkey"
            columns: ["dest_country"]
            isOneToOne: false
            referencedRelation: "countries"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "sub_orders_warehouse_id_fkey"
            columns: ["warehouse_id"]
            isOneToOne: false
            referencedRelation: "warehouses"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      fn_admin_review_album: {
        Args: { p_album_id: string; p_decision: string; p_note?: string }
        Returns: undefined
      }
      fn_cs_cancel_quote: { Args: { p_quote_id: string }; Returns: undefined }
      fn_cs_create_quote: {
        Args: { p_country: string; p_customer_id: string | null; p_items: Json; p_note?: string; p_valid_days?: number }
        Returns: Json
      }
      fn_cs_find_customers: {
        Args: { p_query: string }
        Returns: { company: string | null; country_code: string | null; email: string | null; full_name: string | null; id: string; locale: string | null; phone: string | null }[]
      }
      fn_factory_add_shipping_photos: { Args: { p_paths: string[]; p_sub_order_id: string }; Returns: undefined }
      fn_factory_delete_album: { Args: { p_album_id: string }; Returns: undefined }
      fn_fin_mark_settlements_paid: {
        Args: { p_amount_cny?: number; p_ids: string[]; p_note?: string; p_paid_at: string; p_ref: string }
        Returns: number
      }
      fn_fin_report: { Args: { p_from: string; p_to: string }; Returns: Json }
      fn_quote_accept: { Args: { p_order_id: string; p_token: string }; Returns: undefined }
      fn_customer_confirm_received: { Args: { p_order_id: string }; Returns: undefined }
      fn_auto_complete_orders: { Args: Record<PropertyKey, never>; Returns: number }
      fn_factory_rework: { Args: { p_sub_order_id: string }; Returns: undefined }
      fn_overdue_payment_reviews: {
        Args: Record<PropertyKey, never>
        Returns: { reference_code: string; order_no: string; country_code: string; amount_usd: number; submitted_at: string }[]
      }
      fn_quote_by_token: { Args: { p_token: string }; Returns: Json }
      fn_fx_record_rates: { Args: { p_rates: Json; p_source: string; p_min_hours?: number }; Returns: Json }
      fn_public_fx_rates: {
        Args: Record<PropertyKey, never>
        Returns: { country_code: string; currency: string; rate: number | null; effective_at: string | null }[]
      }
      fn_submit_album: {
        Args: { p_album_id: string | null; p_category: string; p_cover_url: string | null; p_pages: string[]; p_pdf_url: string | null; p_source: string; p_title: Json }
        Returns: string
      }
      fn_wh_add_customs_doc: {
        Args: { p_batch_id: string; p_doc_no: string; p_doc_type: string; p_file_path: string }
        Returns: string
      }
      fn_wh_register_gps_tags: { Args: { p_codes: string[]; p_provider?: string }; Returns: number }
      fn_wh_unbind_gps: { Args: { p_parcel_id: string; p_reason: string }; Returns: undefined }
      fn_wh_update_batch: {
        Args: { p_batch_id: string; p_bl_no: string; p_container_no: string; p_eta: string | null; p_etd: string | null }
        Returns: undefined
      }
      _cleanup: { Args: never; Returns: boolean }
      _contract_on: { Args: { "": string }; Returns: unknown }
      _currtest: { Args: never; Returns: number }
      _db_privs: { Args: never; Returns: unknown[] }
      _extensions: { Args: never; Returns: unknown[] }
      _get: { Args: { "": string }; Returns: number }
      _get_latest: { Args: { "": string }; Returns: number[] }
      _get_note: { Args: { "": string }; Returns: string }
      _is_verbose: { Args: never; Returns: boolean }
      _prokind: { Args: { p_oid: unknown }; Returns: unknown }
      _query: { Args: { "": string }; Returns: string }
      _refine_vol: { Args: { "": string }; Returns: string }
      _retval: { Args: { "": string }; Returns: string }
      _table_privs: { Args: never; Returns: unknown[] }
      _temptypes: { Args: { "": string }; Returns: string }
      _todo: { Args: never; Returns: string }
      auth_factory_id: { Args: never; Returns: string }
      auth_role: {
        Args: never
        Returns: Database["public"]["Enums"]["user_role"]
      }
      col_is_null:
        | {
            Args: {
              column_name: unknown
              description?: string
              schema_name: unknown
              table_name: unknown
            }
            Returns: string
          }
        | {
            Args: {
              column_name: unknown
              description?: string
              table_name: unknown
            }
            Returns: string
          }
      col_not_null:
        | {
            Args: {
              column_name: unknown
              description?: string
              schema_name: unknown
              table_name: unknown
            }
            Returns: string
          }
        | {
            Args: {
              column_name: unknown
              description?: string
              table_name: unknown
            }
            Returns: string
          }
      diag:
        | {
            Args: { msg: unknown }
            Returns: {
              error: true
            } & "Could not choose the best candidate function between: public.diag(msg => text), public.diag(msg => anyelement). Try renaming the parameters or the function itself in the database so function overloading can be resolved"
          }
        | {
            Args: { msg: string }
            Returns: {
              error: true
            } & "Could not choose the best candidate function between: public.diag(msg => text), public.diag(msg => anyelement). Try renaming the parameters or the function itself in the database so function overloading can be resolved"
          }
      diag_test_name: { Args: { "": string }; Returns: string }
      do_tap:
        | { Args: never; Returns: string[] }
        | { Args: { "": string }; Returns: string[] }
      fail:
        | { Args: never; Returns: string }
        | { Args: { "": string }; Returns: string }
      findfuncs: { Args: { "": string }; Returns: string[] }
      finish: { Args: { exception_on_failure?: boolean }; Returns: string[] }
      fn_whatsapp_otp_check: {
        Args: { p_code_hash: string; p_phone: string }
        Returns: string
      }
      fn_whatsapp_otp_issue: {
        Args: { p_code_hash: string; p_phone: string }
        Returns: string
      }
      fn_admin_publish_product: {
        Args: { p_action: string; p_product_id: string }
        Returns: undefined
      }
      fn_add_shipment_event: {
        Args: {
          p_node: string
          p_note?: string
          p_occurred_at: string
          p_order_id: string
        }
        Returns: number
      }
      fn_admin_review_profile: {
        Args: { p_approve: boolean; p_factory_id: string; p_reason?: string }
        Returns: undefined
      }
      fn_auth_agent_countries: { Args: never; Returns: string[] }
      fn_batch_departed_at: { Args: { p_batch_id: string }; Returns: string }
      fn_batch_has_customer_parcel: {
        Args: { p_batch_id: string }
        Returns: boolean
      }
      fn_cancel_order: { Args: { p_order_id: string }; Returns: undefined }
      fn_create_order: {
        Args: {
          p_cart: Json
          p_consignee: Json
          p_country: string
          p_customer_id?: string
          p_plan: Database["public"]["Enums"]["payment_plan"]
        }
        Returns: string
      }
      fn_chat_agent_send: {
        Args: { p_body: string; p_conversation_id: string; p_image_path?: string }
        Returns: number
      }
      fn_chat_agent_update: {
        Args: { p_action: string; p_conversation_id: string }
        Returns: undefined
      }
      fn_chat_pick_agent: { Args: { p_country: string }; Returns: string }
      fn_chat_visible: { Args: { p_conversation_id: string }; Returns: boolean }
      fn_cs_review_order: {
        Args: {
          p_account_id?: string
          p_decision: string
          p_extra?: Json
          p_note?: string
          p_order_id: string
        }
        Returns: Json
      }
      fn_admin_gateway_secret_keys: { Args: never; Returns: { keys: string[]; provider: string }[] }
      fn_admin_save_gateway: {
        Args: {
          p_charge_currency: string
          p_clear?: string[]
          p_countries: string[]
          p_enabled: boolean
          p_methods: string[]
          p_mode: string
          p_provider: string
          p_public: Json
          p_secrets?: Json
        }
        Returns: Json
      }
      fn_gateway_payment_succeeded: {
        Args: { p_amount: number; p_currency: string; p_provider_ref: string; p_result?: Json; p_session_id: string }
        Returns: Json
      }
      fn_payment_start: {
        Args: { p_method: string; p_payment_id: string; p_provider?: string }
        Returns: Json
      }
      fn_dispatch_order: { Args: { p_order_id: string }; Returns: number }
      fn_expire_unpaid_orders: { Args: never; Returns: number }
      fn_factory_accept: {
        Args: { p_sub_order_id: string }
        Returns: undefined
      }
      fn_factory_ship: {
        Args: {
          p_carrier: string
          p_expected_arrival: string
          p_sub_order_id: string
          p_tracking_no: string
        }
        Returns: undefined
      }
      fn_factory_start: { Args: { p_sub_order_id: string }; Returns: undefined }
      fn_factory_submit_product: {
        Args: {
          p_category: string
          p_cover_url: string
          p_description: Json
          p_name: Json
          p_product_id: string
          p_skus: Json
        }
        Returns: string
      }
      fn_factory_submit_profile: {
        Args: {
          p_capacity: Json
          p_certifications: Json
          p_cover_url: string
          p_intro: Json
          p_name: Json
        }
        Returns: undefined
      }
      fn_factory_transition: {
        Args: { p_from: string; p_sub_order_id: string; p_to: string }
        Returns: undefined
      }
      fn_order_visible: { Args: { p_order_id: string }; Returns: boolean }
      fn_parcel_visible_to_customer: {
        Args: { p_parcel_id: string }
        Returns: boolean
      }
      fn_release_sub_order: {
        Args: { p_sub_order_id: string }
        Returns: undefined
      }
      fn_request_ip: { Args: never; Returns: unknown }
      fn_review_payment: {
        Args: {
          p_actual_amount?: number
          p_bank_txn_ref?: string
          p_decision: string
          p_fee_amount?: number
          p_fx_note?: string
          p_payment_id: string
          p_reason?: string
        }
        Returns: Json
      }
      fn_setting_numeric: { Args: { p_key: string }; Returns: number }
      fn_submit_payment: {
        Args: {
          p_account_id: string
          p_note: string
          p_paid_amount: number
          p_paid_at: string
          p_payment_id: string
          p_proof_hash: string
          p_proof_url: string
        }
        Returns: Json
      }
      fn_wh_add_to_batch: {
        Args: { p_batch_id: string; p_sub_order_id: string }
        Returns: undefined
      }
      fn_wh_advance_batch: {
        Args: { p_batch_id: string; p_to: string }
        Returns: undefined
      }
      fn_wh_bind_gps: {
        Args: { p_parcel_id: string; p_photo_url: string; p_tag_code: string }
        Returns: undefined
      }
      fn_wh_create_batch: {
        Args: {
          p_bl_no: string
          p_container_no: string
          p_dest_country: string
          p_eta: string
          p_etd: string
          p_mode: string
        }
        Returns: string
      }
      fn_wh_customs_event: {
        Args: {
          p_batch_id: string
          p_node: string
          p_note?: string
          p_occurred_at: string
        }
        Returns: undefined
      }
      fn_wh_receive: {
        Args: {
          p_cartons: number
          p_note?: string
          p_photos: string[]
          p_qc_result: string
          p_sub_order_id: string
          p_volume_cbm: number
          p_weight_kg: number
        }
        Returns: undefined
      }
      fn_wh_release: { Args: { p_sub_order_id: string }; Returns: undefined }
      format_type_string: { Args: { "": string }; Returns: string }
      has_unique: { Args: { "": string }; Returns: string }
      in_todo: { Args: never; Returns: boolean }
      is_empty: { Args: { "": string }; Returns: string }
      isnt_empty: { Args: { "": string }; Returns: string }
      lives_ok: { Args: { "": string }; Returns: string }
      no_plan: { Args: never; Returns: boolean[] }
      num_failed: { Args: never; Returns: number }
      os_name: { Args: never; Returns: string }
      pass:
        | { Args: never; Returns: string }
        | { Args: { "": string }; Returns: string }
      pg_version: { Args: never; Returns: string }
      pg_version_num: { Args: never; Returns: number }
      pgtap_version: { Args: never; Returns: number }
      recompute_sell_price: { Args: { p_sku: string }; Returns: undefined }
      runtests:
        | { Args: never; Returns: string[] }
        | { Args: { "": string }; Returns: string[] }
      skip:
        | { Args: { "": string }; Returns: string }
        | { Args: { how_many: number; why: string }; Returns: string }
      throws_ok: { Args: { "": string }; Returns: string }
      todo:
        | { Args: { how_many: number }; Returns: boolean[] }
        | { Args: { how_many: number; why: string }; Returns: boolean[] }
        | { Args: { why: string }; Returns: boolean[] }
        | { Args: { how_many: number; why: string }; Returns: boolean[] }
      todo_end: { Args: never; Returns: boolean[] }
      todo_start:
        | { Args: never; Returns: boolean[] }
        | { Args: { "": string }; Returns: boolean[] }
    }
    Enums: {
      order_source: "web" | "cs_assisted" | "sales_onsite" | "exhibition"
      order_status:
        | "pending_payment"
        | "payment_review"
        | "confirmed"
        | "in_fulfillment"
        | "shipped"
        | "delivered"
        | "completed"
        | "cancelled"
      payment_kind: "deposit" | "balance" | "full"
      payment_plan: "full" | "deposit30" | "deposit50"
      payment_state:
        | "unpaid"
        | "first_review"
        | "first_confirmed"
        | "balance_review"
        | "fully_paid"
      review_status:
        | "pending"
        | "submitted"
        | "partial"
        | "approved"
        | "rejected"
      user_role:
        | "customer"
        | "factory"
        | "warehouse"
        | "finance"
        | "cs"
        | "cs_lead"
        | "admin"
    }
    CompositeTypes: {
      _time_trial_type: {
        a_time: number | null
      }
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
      order_source: ["web", "cs_assisted", "sales_onsite", "exhibition"],
      order_status: [
        "pending_payment",
        "payment_review",
        "confirmed",
        "in_fulfillment",
        "shipped",
        "delivered",
        "completed",
        "cancelled",
      ],
      payment_kind: ["deposit", "balance", "full"],
      payment_plan: ["full", "deposit30", "deposit50"],
      payment_state: [
        "unpaid",
        "first_review",
        "first_confirmed",
        "balance_review",
        "fully_paid",
      ],
      review_status: [
        "pending",
        "submitted",
        "partial",
        "approved",
        "rejected",
      ],
      user_role: [
        "customer",
        "factory",
        "warehouse",
        "finance",
        "cs",
        "cs_lead",
        "admin",
      ],
    },
  },
} as const
