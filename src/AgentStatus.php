<?php

namespace XeShader;

use Phpxe\Desktop\Desktop;
use XeAgent\Client\XeAgent;

require_once __DIR__ . '/XeAgent.php';

/** xe-shader's link to xe-agent: connects, and tells the page the state to show in its corner. */
final class AgentStatus
{
    private const APP_ID = 'com.acidtumbleweed.xeshader';

    private ?XeAgent $ai = null;
    private ?string $status = null;
    private bool $tried = false;

    /** The tasks xe-shader announces to xe-agent. */
    public static function Tasks(): array
    {
        return [
            ['name' => 'explain_error', 'label' => 'Explain why a shader does not work', 'effort' => 'medium'],
            ['name' => 'write_shader', 'label' => 'Write a shader from a description', 'effort' => 'high'],
            ['name' => 'write_scene', 'label' => 'Write a scene from a description', 'effort' => 'medium'],
        ];
    }

    /** Says hello to xe-agent (or fails quietly when it isn't running). */
    public function Connect(): void
    {
        $this->tried = true;
        $this->ai = null;
        $this->status = null;
        try
        {
            $this->ai = XeAgent::Connect(
                self::APP_ID,
                'xe-shader',
                self::Tasks(),
                Desktop::DataDir() . '/xe-agent.key',
                'Writes and explains GLSL fragment shaders.'
            );
            $this->status = $this->ai?->Status();
        }
        catch (\Throwable)
        {
            $this->ai = null;
            $this->status = null;
        }
    }

    /** The variables for the status corner: state (on, pending, off) and the label to read. */
    public function ForPage(): array
    {
        if (!$this->tried)
            $this->Connect();
        return match ($this->status) {
            'allowed' => ['state' => 'on', 'label' => 'AI: connected'],
            'pending' => ['state' => 'pending', 'label' => 'AI: waiting for approval in xe-agent'],
            'blocked' => ['state' => 'off', 'label' => 'AI: blocked in xe-agent'],
            default => ['state' => 'off', 'label' => 'AI: xe-agent not running'],
        };
    }

    /** The connection to xe-agent, made now if this request hasn't tried yet (null when it isn't running). */
    public function Agent(): ?XeAgent
    {
        if (!$this->tried)
            $this->Connect();
        return $this->ai;
    }
}
