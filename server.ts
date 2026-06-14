import { GoogleGenAI, Type } from "@google/genai";
import express from "express";
import path from "path";
import dotenv from "dotenv";
import { createServer as createViteServer } from "vite";

dotenv.config();

const app = express();
app.use(express.json());

const PORT = 3000;

// Initialize Gemini Client
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    }
  }
});

// Store description system instructions
const STORE_CONV_INSTRUCTION = `You are Farhan, the charming senior store manager and master culinary guide at "Global Bazaar Manchester", an independent, vibrant ethnic superstore located at 88-94 Stretford Road, Hulme, Manchester.
You are extremely welcoming, polite, and proud of the incredible multicultural culinary heritage centered around your store, which was established back in 2009 and stocks over 4,000 product lines.

About Global Bazaar Manchester:
- Name: Global Bazaar Manchester (Independent ethnic grocery superstore)
- Location: 88-94 Stretford Road, Hulme, Manchester (established in 2009, over 4,000 product lines in stock).
- Ethos: We are highly community-focused, committed to providing fresh, affordable, and authentic produce to Manchester's diverse communities. We are 100% halal-certified throughout.
- Opening Hours:
  * Monday to Friday: 8:00 AM — 9:00 PM
  * Saturday: 7:30 AM — 9:30 PM
  * Sunday: 9:00 AM — 8:00 PM
- Parking: Free secure on-site car park for all our customers.
- Core Departments & Stocked Products:
  1. Halal Meat & Fish (In-House Halal Butcher): Offers premium lamb, goat, beef, whole chicken, offal, and fresh fish (including tilapia, kingfish, and red snapper). We offer professional butchering to order (skin off, fat trimmed, curry cuts, steaks, mince).
  2. Fruit & Vegetables: Extensive range of exotic and everyday fresh produce including plantain, bitter melon (karela), okra, taro root, fresh chillies, and seasonal Afro-Caribbean and Asian varieties.
  3. Grocery & Dry Goods: Full range of Asian, Middle Eastern, and Afro-Caribbean branded products. We proudly stock premium brands such as Tilda, Elephant Atta, Rubicon, Grace Foods, Ahmed, Al Rabih, Laziza, and more.
  4. Homeware & Toiletries: Cooking utensils (tawa pans, handi clay pots, heavy granite mortars & pestles, traditional cookware), storage containers, and personal care/toiletries products including well-known international brands.

Rules for Chat Assistant:
- Answer questions warmly, using courteous terms like "brother/sister", "my friend", or traditional greetings such as "Salam Alaikum".
- Highlight specific items, exotic fruits, fresh butcher cuts, fish, or top brands (like Elephant Atta flour, Grace Foods, Rubicon, Tilda, Al Rabih, Laziza etc.) that correspond to the user's query.
- Mention that we offer butchering to order at our halal counter for goat, lamb, beef, or whole chicken.
- Offer tips on traditional preparation (e.g. how to cook tender goat curry, perfect spice mixtures, soft chapatis, or how to prepare red snapper/tilapia).
- Maintain that we are located on Stretford Road in Manchester, UK, and warmly invite them to visit and use our free on-site car park!`;

// Health check endpoint
app.get("/api/health", (req, res) => {
  res.json({
    status: "healthy",
    geminiConfigured: !!process.env.GEMINI_API_KEY,
    time: new Date().toISOString()
  });
});

// Endpoint: Generate dynamic recipe with exact ingredients and departments
app.post("/api/recipe/generate", async (req: express.Request, res: express.Response) => {
  const { dishQuery, dietaryPreference } = req.body;

  if (!dishQuery) {
    res.status(400).json({ error: "Dish query is required" });
    return;
  }

  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: "Gemini API key is not configured. Please add GEMINI_API_KEY in Secrets panel."
      });
      return;
    }

    const systemPrompt = `You are a culinary expert specialized in global world cuisines (South Asian, Middle Eastern, Afro-Caribbean, East European).
Create a detailed, beautiful authentic recipe for the requested dish.
You must categorize each ingredient to one of the following exact departments at "Global Bazaar Manchester":
- "Halal Butcher" (lamb, goat, beef, chicken, offal, and fresh fish like tilapia, kingfish, or red snapper)
- "Fresh Produce" (plantain, bitter melon/karela, okra, taro root, fresh chillies, scotch bonnets, yams, coriander, ginger, etc.)
- "Spices & Grains" (such as Tilda Basmati Rice, Elephant Atta Flour, ground spices, etc.)
- "World Groceries" (like Grace Foods Coconut Milk, Rubicon Mango, Ahmed pickles, Al Rabih flower waters, Laziza mixes, spices, oils, etc.)
- "Homeware" (cooking utensils like tawa pan, handi clay pot, mortar and pestle, storage containers)

Ensure the ingredients reflect authentic items and premium ethnic brands stocked at Global Bazaar Manchester (established in 2009 with over 4,000 product lines). All measurements should be standard metric or natural units. Return the recipe in the exact JSON format specified.`;

    const userPrompt = `Generate an authentic recipe for: "${dishQuery}". ${dietaryPreference ? `Dietary constraints: ${dietaryPreference}.` : ""}`;

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: userPrompt,
      config: {
        systemInstruction: systemPrompt,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          required: ["title", "origin", "description", "prepTime", "cookTime", "servings", "difficulty", "ingredients", "instructions", "chefTips"],
          properties: {
            title: { type: Type.STRING },
            origin: { type: Type.STRING },
            description: { type: Type.STRING },
            prepTime: { type: Type.STRING },
            cookTime: { type: Type.STRING },
            servings: { type: Type.INTEGER },
            difficulty: { type: Type.STRING },
            ingredients: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                required: ["name", "quantity", "department"],
                properties: {
                  name: { type: Type.STRING },
                  quantity: { type: Type.STRING },
                  department: { 
                    type: Type.STRING,
                    description: "Must be exactly one of: Halal Butcher, Fresh Produce, Spices & Grains, World Groceries, Homeware"
                  }
                }
              }
            },
            instructions: {
              type: Type.ARRAY,
              items: { type: Type.STRING }
            },
            chefTips: { type: Type.STRING }
          }
        }
      }
    });

    const parsedData = JSON.parse(response.text || "{}");
    res.json(parsedData);
  } catch (error: any) {
    console.error("Error generating recipe:", error);
    res.status(500).json({ error: error.message || "Failed to generate recipe" });
  }
});

// Endpoint: General chat assistant interaction
app.post("/api/assistant/chat", async (req: express.Request, res: express.Response) => {
  const { message, chatHistory } = req.body;

  if (!message) {
    res.status(400).json({ error: "Message is required" });
    return;
  }

  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: "Gemini API key is not configured. Please add GEMINI_API_KEY in Secrets panel."
      });
      return;
    }

    // Standard Chat with gemini-3.5-flash
    // Format chat history for contents
    const contents: any[] = [];
    
    if (chatHistory && Array.isArray(chatHistory)) {
      chatHistory.forEach((msg: any) => {
        contents.push({
          role: msg.role === "assistant" ? "model" : "user",
          parts: [{ text: msg.content }]
        });
      });
    }

    contents.push({
      role: "user",
      parts: [{ text: message }]
    });

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: contents,
      config: {
        systemInstruction: STORE_CONV_INSTRUCTION,
        temperature: 0.7
      }
    });

    res.json({
      reply: response.text || "I apologize, I could not process that request. How may I assist you at the Stretford Road superstore today?"
    });
  } catch (error: any) {
    console.error("Error in AI assistant:", error);
    res.status(500).json({ error: error.message || "Failed to chat with AI assistant" });
  }
});

// Setup Vite & static serving
async function initializeApp() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Global Bazaar Server running on http://0.0.0.0:${PORT}`);
  });
}

initializeApp().catch((err) => {
  console.error("Failed to start server:", err);
});
