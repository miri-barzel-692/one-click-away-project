import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface AgentAction {
  type: string;
  payload: any;
}
export interface AgentResponse {
  text: string;
  actions: AgentAction[];
}

@Injectable({ providedIn: 'root' })
export class AiGuideService {
  private http = inject(HttpClient);
  private readonly api = environment.apiUrl;

  send(message: string): Observable<AgentResponse> {
    const token = localStorage.getItem('admin_token') ?? '';
    const headers = new HttpHeaders({ 'x-admin-token': token });
    return this.http.post<AgentResponse>(`${this.api}/agent/chat`, { message }, { headers });
  }

  // סטרימינג: קורא את התשובה חלק-חלק. onText לכל קטע טקסט, onDone בסוף עם הפעולות.
  async sendStream(
    message: string,
    onText: (chunk: string) => void,
    onDone: (actions: AgentAction[]) => void,
  ): Promise<void> {
    const token = localStorage.getItem('admin_token') ?? '';
    const res = await fetch(`${this.api}/agent/chat/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-admin-token': token },
      body: JSON.stringify({ message }),
    });

    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.trim()) continue;
        const msg = JSON.parse(line);
        if (msg.type === 'text') onText(msg.value);
        else if (msg.type === 'done') onDone(msg.actions ?? []);
      }
    }
  }
}