import { chromium } from 'playwright';
import { getChatCompletion } from '../services/openai';
import { getCurrentDateTimePrompt } from '../utils/time';

export class AutomationAgent {
  static async run(
    query: string,
    onStatus: (msg: string) => void,
    clientTime?: string,
    clientTimezone?: string
  ): Promise<string> {
    onStatus('Analyzing browser automation instructions...');

    // 1. Extract automation intent using OpenAI GPT-4o
    const systemPrompt = `You are the Automation Agent router. Parse the user's request for browser automation.
Extract:
- 'url': The starting website URL. If not specified, default to a Google Search 'https://www.google.com'.
- 'searchTerm': Any keywords the user wants to type or search for.
- 'description': A friendly step-by-step plan of what we will do.

Respond ONLY with a JSON object in this format:
{
  "url": "https://...",
  "searchTerm": "...",
  "description": "..."
}

${getCurrentDateTimePrompt(clientTime, clientTimezone)}`;

    let instructions = {
      url: 'https://www.google.com',
      searchTerm: '',
      description: 'Search on Google and summarize results.'
    };

    try {
      const completionText = await getChatCompletion([
        { role: 'system', content: systemPrompt },
        { role: 'user', content: query }
      ], 'json_object');
      instructions = JSON.parse(completionText);
    } catch (e) {
      console.error('Failed to parse automation instructions, using defaults.', e);
    }

    onStatus(`Plan: ${instructions.description}`);
    onStatus('Launching Playwright Chrome instance (headed)...');

    let browser;
    let page;
    let resultMarkdown = '';

    try {
      // Launch browser. Using headless: false to make it headed so the user can watch the automation.
      // We check if we are running in docker or headless environment and handle it.
      const isDocker = process.env.IS_DOCKER === 'true';
      browser = await chromium.launch({
        headless: isDocker,
        args: ['--no-sandbox', '--disable-setuid-sandbox']
      });

      const context = await browser.newContext({
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36'
      });
      page = await context.newPage();

      onStatus(`Navigating to ${instructions.url}...`);
      await page.goto(instructions.url, { waitUntil: 'load', timeout: 30000 });

      // Run specific workflows based on URL
      if (instructions.url.includes('google.com')) {
        onStatus(`Executing search for "${instructions.searchTerm}"...`);
        const searchInput = await page.locator('textarea[name="q"], input[name="q"]').first();
        await searchInput.fill(instructions.searchTerm);
        await searchInput.press('Enter');
        
        onStatus('Waiting for Google search results...');
        await page.waitForSelector('#search', { timeout: 10000 });
        
        onStatus('Extracting search results...');
        const results = await page.$$eval('#search .g', (elements) => {
          return elements.map(el => {
            const titleEl = el.querySelector('h3');
            const linkEl = el.querySelector('a');
            const snippetEl = el.querySelector('.VwiC3b');
            return {
              title: titleEl ? titleEl.textContent : '',
              url: linkEl ? linkEl.href : '',
              snippet: snippetEl ? snippetEl.textContent : ''
            };
          }).filter(r => r.title && r.url).slice(0, 5);
        });

        resultMarkdown = `### Google Search Results for: *${instructions.searchTerm}*\n\n`;
        results.forEach((r, idx) => {
          resultMarkdown += `${idx + 1}. **[${r.title}](${r.url})**\n   ${r.snippet}\n\n`;
        });

      } else if (instructions.url.includes('remoteok.com')) {
        onStatus(`Searching RemoteOK for jobs containing "${instructions.searchTerm}"...`);
        // Navigate directly to the search page for RemoteOK
        const searchUrl = `https://remoteok.com/remote-${encodeURIComponent(instructions.searchTerm)}-jobs`;
        await page.goto(searchUrl, { waitUntil: 'load', timeout: 30000 });
        
        onStatus('Waiting for job listings to load...');
        await page.waitForTimeout(5000); // Wait for cloudflare/load to stabilize
        
        const jobs = await page.$$eval('tr.job', (elements) => {
          return elements.map(el => {
            const titleEl = el.querySelector('.title h2');
            const companyEl = el.querySelector('.company h3');
            const locationEl = el.querySelector('.location');
            const salaryEl = el.querySelector('.salary');
            const linkEl = el.querySelector('a.prevent-default');
            
            return {
              title: titleEl ? titleEl.textContent?.trim() : '',
              company: companyEl ? companyEl.textContent?.trim() : '',
              location: locationEl ? locationEl.textContent?.trim() : '',
              salary: salaryEl ? salaryEl.textContent?.trim() : '',
              url: linkEl ? 'https://remoteok.com' + linkEl.getAttribute('href') : ''
            };
          }).filter(j => j.title).slice(0, 5);
        });

        resultMarkdown = `### Remote OK Jobs Found for: *${instructions.searchTerm}*\n\n`;
        if (jobs.length === 0) {
          resultMarkdown += `No remote jobs found matching *${instructions.searchTerm}* at this time.\n`;
        } else {
          resultMarkdown += `| Job Title | Company | Location | Salary | Apply Link |\n`;
          resultMarkdown += `| :--- | :--- | :--- | :--- | :--- |\n`;
          jobs.forEach(j => {
            resultMarkdown += `| **${j.title}** | ${j.company} | ${j.location || 'Remote'} | ${j.salary || 'N/A'} | [Apply Here](${j.url}) |\n`;
          });
        }

      } else {
        // Generic page summarization
        onStatus('Scraping page contents...');
        const title = await page.title();
        const textContent = await page.evaluate(() => document.body.innerText);
        const snippet = textContent.replace(/\s+/g, ' ').substring(0, 1500);

        resultMarkdown = `### Page Summary: [${title}](${instructions.url})\n\n`;
        resultMarkdown += `**Extracted Snippet:**\n> ${snippet}...\n\n`;
        
        // Use OpenAI to summarize the snippet
        onStatus('Summarizing page content via AI...');
        const summaryPrompt = `Summarize the following website content. Focus on key information, services, or facts.
Website Title: ${title}
Content: ${snippet}`;
        
        const summary = await getChatCompletion([
          { role: 'user', content: summaryPrompt }
        ]);
        resultMarkdown += `**AI Summary:**\n${summary}`;
      }

      onStatus('Automation task completed successfully.');
      return resultMarkdown;

    } catch (error) {
      console.error('Playwright execution error:', error);
      onStatus('Automation task failed.');
      return `### Browser Automation Failed\nAn error occurred while executing the automation plan:\n\`\`\`\n${(error as Error).message}\n\`\`\``;
    } finally {
      if (browser) {
        onStatus('Closing browser session...');
        await browser.close();
      }
    }
  }
}
