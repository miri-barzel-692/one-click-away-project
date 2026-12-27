import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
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
@Injectable({
  providedIn: 'root'
})
export class AiGuideService {
  private http = inject(HttpClient);
  private readonly api = environment.apiUrl;

  send(message: string): Observable<AgentResponse> {
    return this.http.post<AgentResponse>(`${this.api}/agent/chat`, { message });
  }
}
