// Transaction classification service using local LLM via LM Studio

const LM_STUDIO_URL = 'http://169.254.32.161:1234';

// Existing categories from the system
const EXISTING_CATEGORIES = [
  'groceries', 'eating_out', 'transport', 'shopping', 'entertainment', 
  'bills', 'cash', 'fuel', 'general', 'transfers', 'savings', 
  'expenses', 'income', 'investments', 'holidays', 'family', 'charity'
];

// Additional categories that might be useful for manual entries
const ADDITIONAL_CATEGORIES = [
  'healthcare', 'personal_care', 'clothing', 'home_improvement', 
  'subscriptions', 'insurance', 'education', 'gifts', 'parking', 
  'delivery_fees', 'professional_services', 'maintenance'
];

const ALL_CATEGORIES = [...EXISTING_CATEGORIES, ...ADDITIONAL_CATEGORIES];

export async function classifyTransaction(description: string): Promise<string> {
  try {
    // Accommodate thinking model - needs more tokens to complete thinking process
    const response = await fetch(`${LM_STUDIO_URL}/v1/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: "qwen/qwen3-4b-thinking-2507",
        messages: [
          {
            role: "user",
            content: `Classify this transaction into exactly one category: groceries, eating_out, transport, shopping, entertainment, bills, fuel, or general.

Transaction: "${description}"

Think about what type of purchase this is, then respond with just the category name.`
          }
        ],
        max_tokens: 2500, // Allow full thinking process - thinking models need lots of tokens for complex reasoning
        temperature: 0.1,
        stream: false
      })
    });

    if (!response.ok) {
      console.warn('LLM classification failed:', response.status);
      return 'general'; // Fallback
    }

    const data = await response.json();
    const rawContent = data.choices?.[0]?.message?.content?.trim() || '';
    
    console.log(`🤖 Raw LLM response for "${description}": "${rawContent}"`);
    
    // Handle thinking model responses properly
    let classification = rawContent;
    
    // If there's a </think> tag, extract content after it
    const thinkEndMatch = classification.match(/<\/think>\s*(.*)/is);
    if (thinkEndMatch) {
      classification = thinkEndMatch[1].trim();
      console.log(`🧠 Extracted after thinking: "${classification}"`);
    } else {
      // If no think tags, clean up the full response
      classification = classification.replace(/<\/?think[^>]*>/gi, '').trim();
    }
    
    // Clean up common response patterns
    classification = classification.replace(/^(category:|the category is|answer:)\s*/i, '').trim();
    classification = classification.toLowerCase();
    
    // Extract first valid word that matches a category
    const words = classification.split(/[\s\n\r,.:;!?]+/).filter((w: string) => w.length > 1);
    for (const word of words) {
      const cleanWord = word.toLowerCase().replace(/[^a-z_]/g, '');
      if (ALL_CATEGORIES.includes(cleanWord)) {
        console.log(`✅ Found valid category: "${cleanWord}" from response: "${rawContent}"`);
        return cleanWord;
      }
    }

    console.warn('LLM returned invalid category:', rawContent, 'for description:', description);
    console.log('📋 Valid categories are:', ALL_CATEGORIES.join(', '));
    return 'general'; // Fallback for invalid responses
    
  } catch (error) {
    console.error('Error classifying transaction:', error);
    return 'general'; // Fallback on error
  }
}

// Batch classification for multiple transactions
export async function classifyTransactions(descriptions: string[]): Promise<string[]> {
  const results = [];
  
  for (const description of descriptions) {
    const category = await classifyTransaction(description);
    results.push(category);
    
    // Small delay to avoid overwhelming the local model
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  
  return results;
}

// Get category display info
export function getCategoryInfo(category: string) {
  const categoryEmojis: Record<string, string> = {
    groceries: '🛒', eating_out: '🍽️', transport: '🚗', shopping: '🛍️',
    entertainment: '🎬', bills: '📄', cash: '💵', fuel: '⛽',
    general: '📦', transfers: '💸', savings: '💰', expenses: '💳',
    income: '💵', investments: '📈', holidays: '✈️', family: '👨‍👩‍👧‍👦',
    charity: '❤️', healthcare: '🏥', personal_care: '🧴', clothing: '👕',
    home_improvement: '🔨', subscriptions: '📱', insurance: '🛡️',
    education: '📚', gifts: '🎁', parking: '🅿️', delivery_fees: '📦',
    professional_services: '💼', maintenance: '🔧'
  };

  const categoryColors: Record<string, string> = {
    groceries: 'green', eating_out: 'orange', transport: 'blue', shopping: 'pink',
    entertainment: 'violet', bills: 'red', cash: 'gray', fuel: 'yellow',
    general: 'indigo', transfers: 'cyan', savings: 'teal', expenses: 'grape',
    income: 'lime', investments: 'yellow', holidays: 'orange', family: 'pink',
    charity: 'red', healthcare: 'red', personal_care: 'pink', clothing: 'violet',
    home_improvement: 'orange', subscriptions: 'blue', insurance: 'gray',
    education: 'indigo', gifts: 'pink', parking: 'yellow', delivery_fees: 'orange',
    professional_services: 'grape', maintenance: 'yellow'
  };

  return {
    emoji: categoryEmojis[category] || '🏷️',
    color: categoryColors[category] || 'gray'
  };
}