package com.mjl.csp.controller;

import com.mjl.csp.common.Result;
import com.mjl.csp.security.UserContext;
import com.mjl.csp.service.TeamService;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/** 团队接口：创建、我的团队、凭邀请码加入、成员列表。 */
@RestController
@RequestMapping("/api/teams")
public class TeamController {

    private final TeamService teamService;

    public TeamController(TeamService teamService) {
        this.teamService = teamService;
    }

    public record CreateReq(String name) {
    }

    public record JoinReq(String inviteCode) {
    }

    @PostMapping
    public Result<Map<String, Object>> create(@RequestBody CreateReq req) {
        return Result.ok(teamService.create(req.name(), UserContext.require()));
    }

    @GetMapping("/mine")
    public Result<List<Map<String, Object>>> mine() {
        return Result.ok(teamService.mine(UserContext.require()));
    }

    @PostMapping("/join")
    public Result<Map<String, Object>> join(@RequestBody JoinReq req) {
        return Result.ok(teamService.join(req.inviteCode(), UserContext.require()));
    }

    @GetMapping("/{teamId}/members")
    public Result<List<Map<String, Object>>> members(@PathVariable long teamId) {
        return Result.ok(teamService.members(teamId, UserContext.require()));
    }
}
