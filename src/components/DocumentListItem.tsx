import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { 
  FileText,      // PDF
  File,          // Другие
  FileSpreadsheet,  // Excel
  FileCode,      // Код
  Trash2,
  Edit2,
  CheckCircle2,
  Clock,
  AlertCircle,
} from 'lucide-react';

interface Document {
  id: string;
  file_name: string;
  file_size: number;
  created_at: string;
  processing_status: 'pending' | 'indexing' | 'completed' | 'failed';
  processing_progress: number;
  ai_summary: string;
  user_summary: string;
  is_indexed: boolean;
}

// Функция для определения иконки по расширению файла
function getFileIcon(fileName: string) {
  const ext = fileName.split('.').pop()?.toLowerCase() || '';
  
  if (['pdf'].includes(ext)) return <FileText className="w-6 h-6 text-red-500" />;
  if (['xls', 'xlsx', 'csv'].includes(ext)) return <FileSpreadsheet className="w-6 h-6 text-green-500" />;
  if (['js', 'ts', 'py', 'java', 'cpp'].includes(ext)) return <FileCode className="w-6 h-6 text-blue-500" />;
  return <File className="w-6 h-6 text-gray-500" />;
}

// Функция для форматирования размера файла
function formatFileSize(bytes: number) {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return Math.round((bytes / Math.pow(k, i)) * 100) / 100 + ' ' + sizes[i];
}

// Компонент для редактирования описания
function EditableSummary({ docId, initialSummary, onUpdate }) {
  const [isEditing, setIsEditing] = useState(false);
  const [summary, setSummary] = useState(initialSummary || '');

  const handleSave = async () => {
    // Сохраняем описание в БД
    const { error } = await supabase
      .from('knowledge_base_documents')
      .update({ user_summary: summary })
      .eq('id', docId);

    if (error) {
      console.error('Error saving summary:', error);
    } else {
      setIsEditing(false);
      onUpdate();
    }
  };

  if (isEditing) {
    return (
      <div className="space-y-2">
        <textarea
          className="w-full p-2 border rounded text-sm"
          rows={3}
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
          placeholder="Введите описание документа..."
        />
        <div className="flex gap-2">
          <button
            onClick={handleSave}
            className="px-3 py-1 bg-blue-500 text-white rounded text-sm hover:bg-blue-600"
          >
            Сохранить
          </button>
          <button
            onClick={() => setIsEditing(false)}
            className="px-3 py-1 bg-gray-300 rounded text-sm hover:bg-gray-400"
          >
            Отменить
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-start gap-2">
      <div className="flex-1">
        <p className="text-sm text-gray-600">
          {summary || <span className="italic text-gray-400">Нет описания</span>}
        </p>
      </div>
      <button
        onClick={() => setIsEditing(true)}
        className="p-1 hover:bg-gray-100 rounded"
        title="Редактировать"
      >
        <Edit2 className="w-4 h-4 text-gray-500" />
      </button>
    </div>
  );
}

// ГЛАВНЫЙ КОМПОНЕНТ
export function DocumentListItem({ knowledgeBaseId, onDocumentDeleted }) {
  const [documents, setDocuments] = useState<Document[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Загружаем документы из БД
  useEffect(() => {
    if (!knowledgeBaseId) return;
    
    async function fetchDocuments() {
      try {
        setLoading(true);
        
        const { data, error } = await supabase
          .from('knowledge_base_documents')
          .select('*')
          .eq('knowledge_base_id', knowledgeBaseId)
          .order('created_at', { ascending: false });

        if (error) throw error;

        setDocuments(data || []);
        setError(null);
      } catch (err) {
        console.error('Error fetching documents:', err);
        setError('Ошибка при загрузке документов');
      } finally {
        setLoading(false);
      }
    }

    fetchDocuments();
    
    // Обновляем каждые 5 секунд (чтобы видеть прогресс индексирования)
    const interval = setInterval(fetchDocuments, 5000);
    return () => clearInterval(interval);
  }, [knowledgeBaseId]);

  // Удаление документа
  const handleDelete = async (docId: string) => {
    if (!confirm('Вы уверены что хотите удалить документ?')) return;

    const { error } = await supabase
      .from('knowledge_base_documents')
      .delete()
      .eq('id', docId);

    if (error) {
      console.error('Error deleting document:', error);
    } else {
      setDocuments(documents.filter(d => d.id !== docId));
      if (onDocumentDeleted) onDocumentDeleted();
    }
  };

  // Статус загрузки
  if (loading) {
    return <div className="text-center py-8">⏳ Загрузка документов...</div>;
  }

  if (error) {
    return <div className="text-red-500 py-4 text-center">❌ {error}</div>;
  }

  if (documents.length === 0) {
    return (
      <div className="text-center py-12 text-gray-500">
        <File className="w-12 h-12 mx-auto mb-3 opacity-30" />
        <p>📁 Документы еще не загружены</p>
        <p className="text-sm">Нажмите "Загрузить документ" для начала</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {documents.map((doc) => (
        <div
          key={doc.id}
          className="border rounded-lg p-4 hover:shadow-md transition bg-white"
        >
          {/* ТОП РЯД: Иконка, название, размер, дата, статус */}
          <div className="flex items-start gap-4 mb-3">
            {/* Иконка файла */}
            <div className="flex-shrink-0 mt-1">
              {getFileIcon(doc.file_name)}
            </div>

            {/* Информация о файле */}
            <div className="flex-1 min-w-0">
              <h3 className="font-semibold text-gray-800 break-all">
                {doc.file_name}
              </h3>
              <div className="flex flex-wrap gap-4 text-xs text-gray-500 mt-1">
                <span>📦 {formatFileSize(doc.file_size)}</span>
                <span>📅 {new Date(doc.created_at).toLocaleDateString('ru-RU')}</span>
              </div>
            </div>

            {/* СТАТУС ИНДЕКСИРОВАНИЯ */}
            <div className="flex items-center gap-2 flex-shrink-0">
              {doc.is_indexed && (
                <CheckCircle2 className="w-5 h-5 text-green-500" title="Проиндексирован" />
              )}
              {doc.processing_status === 'indexing' && (
                <Clock className="w-5 h-5 text-blue-500 animate-spin" title="Идет индексирование" />
              )}
              {doc.processing_status === 'failed' && (
                <AlertCircle className="w-5 h-5 text-red-500" title="Ошибка индексирования" />
              )}

              {/* Кнопка удаления */}
              <button
                onClick={() => handleDelete(doc.id)}
                className="p-2 hover:bg-red-50 rounded text-red-500 hover:text-red-700"
                title="Удалить"
              >
                <Trash2 className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* ПОЛОСКА ПРОГРЕССА ИНДЕКСИРОВАНИЯ */}
          {doc.processing_status === 'indexing' && (
            <div className="mb-3">
              <div className="flex justify-between text-xs text-gray-500 mb-1">
                <span>Индексирование...</span>
                <span>{doc.processing_progress}%</span>
              </div>
              <div className="w-full bg-gray-200 rounded-full h-2">
                <div
                  className="bg-blue-500 h-2 rounded-full transition-all duration-300"
                  style={{ width: `${doc.processing_progress}%` }}
                />
              </div>
            </div>
          )}

          {/* ОПИСАНИЕ ДОКУМЕНТА */}
          <div className="bg-gray-50 p-3 rounded">
            <div className="text-xs font-semibold text-gray-600 mb-2">
              📝 Описание:
            </div>
            <EditableSummary 
              docId={doc.id}
              initialSummary={doc.user_summary || doc.ai_summary}
              onUpdate={() => {
                // Перезагруженем список
                setDocuments([...documents]);
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
