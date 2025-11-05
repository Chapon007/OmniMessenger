// Этот код нужно полностью вставить в файл /supabase/functions/get-user-status/index.ts

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient, SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';

// Вспомогательная функция для получения ID пользователя из JWT токена
async function getUserIdFromToken(req: Request, supabaseClient: SupabaseClient): Promise<string> {
  const authHeader = req.headers.get('Authorization');
  if (!authHeader) throw new Error('Отсутствует заголовок авторизации');
  
  const { data: { user }, error } = await supabaseClient.auth.getUser(authHeader.replace('Bearer ', ''));
  if (error || !user) throw new Error('Неверный токен');
  
  return user.id;
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: { 
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    } });
  }

  try {
    // 1. Создаем клиенты Supabase
    const supabaseClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!);
    const adminClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

    // 2. Получаем ID пользователя из его токена
    const authUserId = await getUserIdFromToken(req, supabaseClient);

    // 3. Ищем запись о пользователе в нашей таблице `users`, чтобы проверить, привязан ли он к организации
    const { data: userData, error: userError } = await adminClient
      .from('users')
      .select('org_id')
      .eq('auth_user_id', authUserId)
      .single();

    if (userError) throw userError;

    // 4. Проверяем, есть ли у него org_id. Если поле не пустое, значит, организация есть.
    const hasOrganization = userData?.org_id !== null;

    // 5. Возвращаем простой ответ: да или нет
    return new Response(JSON.stringify({ hasOrganization: hasOrganization }), {
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      status: 200,
    });

  } catch (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      status: 400,
    });
  }
});