import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { Checkbox } from './Checkbox';  // Используйте ваш компонент checkbox

export function AgentSelector({ knowledgeBaseId }) {
  const [agents, setAgents] = useState([]);
  const [selectedAgents, setSelectedAgents] = useState([]);
  const [loading, setLoading] = useState(true);

  // Загружаем список агентов
  useEffect(() => {
    async function fetchAgents() {
      try {
        setLoading(true);

        // Получаем все агенты организации
        const { data: agents, error: agentsError } = await supabase
          .from('messenger_accounts')
          .select('id, account_name, channel_type');

        if (agentsError) throw agentsError;

        // Получаем связанные агенты для этой базы
        const { data: linkedAgents, error: linkedError } = await supabase
          .from('knowledge_base_agents')
          .select('messenger_account_id')
          .eq('knowledge_base_id', knowledgeBaseId);

        if (linkedError) throw linkedError;

        setAgents(agents || []);
        setSelectedAgents(linkedAgents?.map(a => a.messenger_account_id) || []);
      } catch (error) {
        console.error('Error loading agents:', error);
      } finally {
        setLoading(false);
      }
    }

    if (knowledgeBaseId) {
      fetchAgents();
    }
  }, [knowledgeBaseId]);

  // Когда пользователь выбирает агента
  const handleAgentToggle = async (agentId: string) => {
    const isSelected = selectedAgents.includes(agentId);

    if (isSelected) {
      // Удаляем связь
      await supabase
        .from('knowledge_base_agents')
        .delete()
        .eq('knowledge_base_id', knowledgeBaseId)
        .eq('messenger_account_id', agentId);

      setSelectedAgents(selectedAgents.filter(id => id !== agentId));
    } else {
      // Добавляем связь
      await supabase
        .from('knowledge_base_agents')
        .insert([
          {
            knowledge_base_id: knowledgeBaseId,
            messenger_account_id: agentId,
          },
        ]);

      setSelectedAgents([...selectedAgents, agentId]);
    }
  };

  if (loading) {
    return <div>⏳ Загрузка агентов...</div>;
  }

  return (
    <div className="p-4 bg-white rounded border">
      <h3 className="font-semibold mb-3">🤖 Выберите агентов для этой базы знаний:</h3>
      
      <div className="space-y-2">
        {agents.map((agent) => (
          <label key={agent.id} className="flex items-center gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={selectedAgents.includes(agent.id)}
              onChange={() => handleAgentToggle(agent.id)}
              className="w-4 h-4"
            />
            <span>
              {agent.channel_type === 'telegram' && '📱'}
              {agent.channel_type === 'whatsapp' && '💬'}
              {agent.channel_type === 'viber' && '📞'}
              {' '}
              {agent.account_name}
            </span>
          </label>
        ))}
      </div>
    </div>
  );
}
